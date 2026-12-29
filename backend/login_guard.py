"""Slows down password guessing per account, not only per address.

The per-minute limiter (backend.security.RateLimiter) counts by IP address and lives in memory, so
someone with many addresses, or a restart, gets around it. This one counts wrong passwords in the
database, twice for every try:

* for this account from this address: five free tries, then a wait that doubles from 30 seconds;
* for this account from anywhere: twenty free tries, then a wait that doubles from a minute.

Waits stop at 15 minutes, so nobody can shut a learner out of their account for long. Devices that are
already signed in and "Continue with Google" are not affected. A try is counted *before* the password
is checked, so sending many guesses at the same moment gains nothing; the right password clears the
count. Only hashes are stored: no names, emails or addresses.
"""

from __future__ import annotations

import hashlib
import logging
import time
from datetime import datetime, timedelta

from sqlalchemy import case, delete, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.database import LoginThrottle, User, naive_now
from backend.errors import CodedHTTPException
from backend.observability import RATE_LIMITED

logger = logging.getLogger("pronunciation_coach.auth")

FORGET_AFTER = timedelta(hours=1)  # a quiet hour starts the count again
MAX_WAIT = timedelta(minutes=15)
# (free tries, first wait): from one address, and from anywhere.
PER_ADDRESS = (5, timedelta(seconds=30))
PER_ACCOUNT = (20, timedelta(minutes=1))
_purged_at = float("-inf")


def _digest(*parts: str) -> str:
    return hashlib.sha256("\x1f".join(parts).encode("utf-8", "replace")).hexdigest()


def _slots(account: str, address: str) -> tuple[tuple[str, tuple[int, timedelta]], ...]:
    return (
        (_digest("address", address, account), PER_ADDRESS),
        (_digest("account", account), PER_ACCOUNT),
    )


def subject(user: User | None, identifier: str = "") -> str:
    """What is being guessed at. Unknown names are counted too, so they behave like real ones."""
    return f"user:{user.id}" if user is not None else f"name:{identifier.strip().lower()}"


def _refuse(db: Session, until: datetime, now: datetime, account: str) -> None:
    db.rollback()
    RATE_LIMITED.labels("login").inc()
    seconds = max(1, int((until - now).total_seconds()) + 1)
    if account.startswith("user:"):
        logger.warning("Too many wrong passwords for %s; waiting %ss", account, seconds)
    minutes = -(-seconds // 60)
    wait = f"{seconds} seconds" if seconds < 60 else "1 minute" if minutes == 1 else f"{minutes} minutes"
    raise CodedHTTPException(
        429, f"Too many wrong passwords. Try again in {wait}.", "too_many_attempts", {"Retry-After": str(seconds)}
    )


def _count(db: Session, key: str, now: datetime) -> int | None:
    """Add one try and return how many there are; None while waiting is required."""
    for _ in range(2):
        added = db.execute(
            update(LoginThrottle)
            .where(LoginThrottle.key == key, or_(LoginThrottle.locked_until.is_(None), LoginThrottle.locked_until <= now))
            .values(
                failures=case((LoginThrottle.last_at < now - FORGET_AFTER, 1), else_=LoginThrottle.failures + 1),
                last_at=now,
                locked_until=None,
            )
            .execution_options(synchronize_session=False)
        ).rowcount
        if added:
            return int(db.scalar(select(LoginThrottle.failures).where(LoginThrottle.key == key)) or 1)
        if db.scalar(select(LoginThrottle.key).where(LoginThrottle.key == key)) is not None:
            return None
        try:
            with db.begin_nested():
                db.add(LoginThrottle(key=key, failures=1, last_at=now))
            return 1
        except IntegrityError:
            continue  # another try got there first: count on its row
    return None


def begin(db: Session, account: str, address: str) -> None:
    """Count this try; raises 429 `too_many_attempts` while the account has to wait."""
    now = naive_now()
    for key, (free, first_wait) in _slots(account, address):
        tries = _count(db, key, now)
        if tries is None:
            until = db.scalar(select(LoginThrottle.locked_until).where(LoginThrottle.key == key)) or now
            _refuse(db, until, now, account)
        elif tries >= free:
            wait = min(MAX_WAIT, first_wait * 2 ** min(tries - free, 10))
            db.execute(
                update(LoginThrottle)
                .where(LoginThrottle.key == key)
                .values(locked_until=now + wait)
                .execution_options(synchronize_session=False)
            )
    db.commit()
    _purge_hourly(db)


def clear(db: Session, account: str, address: str | None = None) -> None:
    """The right password (or a reset) was given. The caller commits."""
    keys = [key for key, _ in _slots(account, address or "")]
    db.execute(delete(LoginThrottle).where(LoginThrottle.key.in_(keys)).execution_options(synchronize_session=False))


def _purge_hourly(db: Session) -> None:
    """Old counts go while the server keeps running too, not only when it starts."""
    global _purged_at
    if time.monotonic() - _purged_at > 3600:
        _purged_at = time.monotonic()
        purge(db)


def purge(db: Session) -> int:
    """Forget old counts; they mean nothing after a day."""
    count = db.execute(
        delete(LoginThrottle)
        .where(LoginThrottle.last_at < naive_now() - timedelta(days=1))
        .execution_options(synchronize_session=False)
    ).rowcount
    db.commit()
    return int(count or 0)
