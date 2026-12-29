"""Accounts: sign up, sign in, sign out and profile management.

A signed-in device is a browser profile key (the same X-Profile-Key every other
endpoint already uses) that has been bound to an account, so history, analytics
and drills authorise exactly as before. Signing out unbinds the device, and a
device left unused for PRONUNCIATION_COACH_SESSION_DAYS is signed out. Passwords
are scrypt-hashed, and wrong ones are counted per account (backend.login_guard).
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import secrets
from datetime import timedelta
from typing import Any
from urllib.parse import urlencode

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete as sql_delete
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend import login_guard, mailer, oauth
from backend.api.deps import profile_key
from backend.config import settings
from backend.database import PasswordReset, PronunciationRecord, User, as_utc, get_db, naive_now
from backend.repositories import (
    ProfileLocked,
    account_for_key,
    add_device,
    authorize,
    delete_account,
    drop_all_devices,
    drop_other_devices,
    find_user,
    find_user_by_email,
    live_devices,
    remove_device,
    username_in_use,
)
from backend.security import (
    AuthError,
    RateLimiter,
    check_password_strength,
    clean_username,
    client_key,
    hash_password,
    needs_rehash,
    normalize_email,
    verify_password,
)


def _private(response: Response) -> None:
    """Answers about an account are never kept by a browser or a proxy."""
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/api/auth", tags=["accounts"], dependencies=[Depends(_private)])
logger = logging.getLogger("pronunciation_coach.auth")

# Password guessing is the thing to slow down, so this is stricter than the audio limit.
_limit = 0 if settings.rate_limit_per_minute <= 0 else max(5, settings.rate_limit_per_minute // 3)
auth_rate_limiter = RateLimiter(_limit, name="auth")
# Sign-up asks on every pause in typing; that must not use up the tries for signing in.
available_rate_limiter = RateLimiter(max(0, settings.rate_limit_per_minute) * 2, name="username_check")


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=256)


class LoginBody(BaseModel):
    # An email address or a username. "email" is the original field name.
    identifier: str | None = Field(default=None, max_length=254)
    email: str | None = Field(default=None, max_length=254)
    password: str = Field(max_length=256)


class RegisterBody(Credentials):
    username: str = Field(max_length=80)
    # Shown in the app; may be shared with other people. Defaults to the username.
    display_name: str | None = Field(default=None, max_length=80)


class RenameBody(BaseModel):
    username: str | None = Field(default=None, max_length=80)
    display_name: str | None = Field(default=None, max_length=80)


class ChangePasswordBody(BaseModel):
    current_password: str = Field(max_length=256)
    new_password: str = Field(max_length=256)


class PasswordBody(BaseModel):
    password: str = Field(max_length=256)


def _need_key(key: str | None) -> str:
    if not key:
        raise AuthError(400, "This browser has no profile key yet. Reload the page and try again.", "profile_key_required")
    return key


def _profile(db: Session, user: User) -> dict[str, Any]:
    attempts = db.scalar(select(func.count()).select_from(PronunciationRecord).where(PronunciationRecord.user_id == user.id))
    return {
        "account": True,
        "username": user.username,
        "display_name": user.display_name or user.username,
        "email": user.email,
        "member_since": as_utc(user.created_at).isoformat() if user.created_at else None,
        "attempts": int(attempts or 0),
        "devices": live_devices(db, user),
        # Made with Google and no password set: there is no current password to ask for.
        "google_only": user.password_hash == oauth.GOOGLE_ONLY,
        "google": user.google_sub is not None,
    }


def _release_key(db: Session, key: str, except_user_id: int | None = None) -> None:
    """A device belongs to one account at a time: unbind it from any other."""
    other = account_for_key(db, key)
    if other is not None and other.id != except_user_id:
        remove_device(db, other, key)


def _check_password(db: Session, user: User, password: str, request: Request, detail: str) -> None:
    """The account's own password, asked for again before something serious. Wrong tries count as at sign-in."""
    account, address = login_guard.subject(user), client_key(request)
    login_guard.begin(db, account, address)
    if not verify_password(password, user.password_hash):
        raise AuthError(401, detail, "invalid_credentials")
    login_guard.clear(db, account, address)


def _require_account(db: Session, key: str | None) -> User:
    user = account_for_key(db, key)
    if user is None:
        raise AuthError(401, "Sign in to manage your account.", "not_signed_in")
    return user


@router.post("/register")
def register(
    request: Request, body: RegisterBody, key: str | None = Depends(profile_key), db: Session = Depends(get_db)
) -> dict[str, Any]:
    auth_rate_limiter.check(client_key(request))
    key = _need_key(key)
    email = normalize_email(body.email)
    name = clean_username(body.username)
    password = check_password_strength(body.password, email=email, username=name)
    if not name:
        raise AuthError(400, "Choose a username.", "username_required")
    display = clean_username(body.display_name) if (body.display_name or "").strip() else name
    if account_for_key(db, key) is not None:
        raise AuthError(409, "This browser is already signed in. Sign out first to create another account.", "already_signed_in")
    if find_user_by_email(db, email) is not None:
        raise AuthError(409, "An account with this email already exists. Try signing in.", "email_taken")

    taken = AuthError(409, "That username is taken. Choose another one.", "username_taken")
    if username_in_use(db, name):
        raise taken
    password_hash = hash_password(password)
    user = find_user(db, name)
    if user is None:
        user = User(
            username=name, display_name=display, key_hash=None, email=email, password_hash=password_hash
        )
        db.add(user)
        try:
            db.flush()
        except IntegrityError:  # someone else signed up with the same name or email a moment ago
            db.rollback()
            if find_user_by_email(db, email) is not None:
                raise AuthError(409, "An account with this email already exists. Try signing in.", "email_taken") from None
            raise taken from None
        add_device(db, user, key)
    else:
        try:
            authorize(db, user, key, claim=True)  # a guest profile this browser owns is upgraded in place
        except ProfileLocked:
            db.rollback()
            raise AuthError(409, "That username is in use on another device. Choose another one.", "username_taken") from None
        user.email = email
        user.display_name = display
        user.password_hash = password_hash
        add_device(db, user, key)  # moves this browser's key out of the guest slot
    db.commit()
    return _profile(db, user)


@router.post("/login")
def login(
    request: Request, body: LoginBody, key: str | None = Depends(profile_key), db: Session = Depends(get_db)
) -> dict[str, Any]:
    auth_rate_limiter.check(client_key(request))
    key = _need_key(key)
    identifier = (body.identifier or body.email or "").strip()
    if not identifier:
        raise AuthError(400, "Enter your email or username.", "identifier_required")
    if "@" in identifier:
        user = find_user_by_email(db, identifier.lower())
    else:
        user = find_user(db, identifier)
        if user is None:  # usernames are case-sensitive in storage; be forgiving when signing in
            same = db.scalars(
                select(User).where(func.lower(User.username) == identifier.lower(), User.password_hash.is_not(None)).limit(2)
            ).all()
            user = same[0] if len(same) == 1 else None  # two old accounts differing only in capitals: don't guess
    if user is not None and user.password_hash is None:
        user = None  # a guest profile has no password to sign in with
    account, address = login_guard.subject(user, identifier), client_key(request)
    login_guard.begin(db, account, address)
    # Always do the hashing work, so timing does not depend on whether the account exists.
    valid = verify_password(body.password or "", user.password_hash if user else None)
    if user is None:
        raise AuthError(
            401,
            "There is no account with that email or username. Check the spelling, or create an account.",
            "no_account",
        )
    if user.password_hash == oauth.GOOGLE_ONLY:
        login_guard.clear(db, account, address)  # there is no password to guess
        db.commit()
        raise AuthError(401, "This account signs in with Google. Use “Continue with Google”.", "use_google")
    if not valid:
        raise AuthError(401, "That password is not right for this account.", "wrong_password")
    login_guard.clear(db, account, address)
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
    _release_key(db, key, except_user_id=user.id)
    add_device(db, user, key)
    db.commit()
    return _profile(db, user)


@router.get("/available")
def availability(
    request: Request,
    username: str = Query("", max_length=80),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Whether a username can be taken, so sign-up can say so before the form is sent."""
    available_rate_limiter.check(client_key(request))
    try:
        name = clean_username(username)
    except HTTPException:
        return {"available": False, "reason": "invalid"}
    if not name:
        return {"available": False, "reason": "empty"}
    taken = username_in_use(db, name)
    return {"available": not taken, "reason": "taken" if taken else None}


@router.post("/logout")
def logout(key: str | None = Depends(profile_key), db: Session = Depends(get_db)) -> dict[str, bool]:
    user = account_for_key(db, key)
    if user is not None and key:
        remove_device(db, user, key)
        db.commit()
    return {"signed_out": True}


@router.post("/logout-others")
def logout_others(key: str | None = Depends(profile_key), db: Session = Depends(get_db)) -> dict[str, Any]:
    """Sign out every other device: for a lost phone, or a shared computer left signed in."""
    user = _require_account(db, key)
    drop_other_devices(db, user, _need_key(key))
    db.commit()
    return _profile(db, user)


@router.get("/me")
def me(key: str | None = Depends(profile_key), db: Session = Depends(get_db)) -> dict[str, Any]:
    user = account_for_key(db, key, seen=True)
    return _profile(db, user) if user is not None else {"account": False}


@router.patch("/me")
def rename(body: RenameBody, key: str | None = Depends(profile_key), db: Session = Depends(get_db)) -> dict[str, Any]:
    user = _require_account(db, key)
    if body.username is None and body.display_name is None:
        raise AuthError(400, "Nothing to change.", "nothing_to_change")
    if body.username is not None:
        name = clean_username(body.username)
        if not name:
            raise AuthError(400, "Choose a username.", "username_required")
        existing = find_user(db, name)
        if (existing is not None and existing.id != user.id) or username_in_use(db, name, except_user_id=user.id):
            raise AuthError(409, "That username is taken. Choose another one.", "username_taken")
        user.username = name
    if body.display_name is not None:
        shown = clean_username(body.display_name)
        if not shown:
            raise AuthError(400, "Enter a name to show on your profile.", "display_name_required")
        user.display_name = shown  # not unique: several people can share a name
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AuthError(409, "That username is taken. Choose another one.", "username_taken") from None
    return _profile(db, user)


@router.post("/password")
def change_password(
    request: Request, body: ChangePasswordBody, key: str | None = Depends(profile_key), db: Session = Depends(get_db)
) -> dict[str, Any]:
    auth_rate_limiter.check(client_key(request))
    user = _require_account(db, key)
    # A Google account with no password yet can add one: this signed-in device is the proof.
    if user.password_hash != oauth.GOOGLE_ONLY:
        _check_password(db, user, body.current_password, request, "Your current password is incorrect.")
        if body.new_password == body.current_password:
            raise AuthError(400, "Choose a password that is different from the current one.", "weak_password")
    user.password_hash = hash_password(check_password_strength(body.new_password, email=user.email, username=user.username))
    db.execute(sql_delete(PasswordReset).where(PasswordReset.user_id == user.id))  # links sent before are void
    drop_other_devices(db, user, _need_key(key))  # other devices must sign in again
    db.commit()
    return _profile(db, user)


@router.post("/delete")
def delete(
    request: Request, body: PasswordBody, key: str | None = Depends(profile_key), db: Session = Depends(get_db)
) -> dict[str, bool]:
    auth_rate_limiter.check(client_key(request))
    user = _require_account(db, key)
    if user.password_hash != oauth.GOOGLE_ONLY:
        _check_password(db, user, body.password, request, "Your password is incorrect.")
    delete_account(db, user)
    return {"deleted": True}


# --- Continue with Google (only when a Google OAuth client is configured) ----------------------


class GoogleStartBody(BaseModel):
    next: str | None = Field(default=None, max_length=300)


class GoogleFinishBody(BaseModel):
    ticket: str = Field(min_length=20, max_length=100)


def _safe_next(path: str | None) -> str:
    """Where to go after signing in: only a path inside this app, never another site."""
    if path and path.startswith("/") and not path.startswith(("//", "/api/")) and "\\" not in path:
        return path
    return "/practice"


def _to_login(**params: str) -> RedirectResponse:
    return RedirectResponse(f"/login?{urlencode(params)}", status_code=303)


def _free_username(db: Session, name: str, email: str) -> str:
    """A unique username from the Google name or the email: "Sam Lee" -> "sam.lee", then "sam.lee2"."""
    base = re.sub(r"[^a-z0-9]+", ".", (name or email.split("@")[0]).lower()).strip(".")[:30] or "learner"
    for candidate in [base, *(f"{base}{n}" for n in range(2, 50))]:
        if find_user(db, candidate) is None and not username_in_use(db, candidate):
            return candidate
    return f"{base}{secrets.randbelow(900_000) + 100_000}"


def _google_account(db: Session, who: dict[str, Any]) -> tuple[User | None, bool]:
    """The account for this Google identity (linked before, matched by a verified email, or new), and
    whether its old password was switched off.

    Sign-up doesn't check that an email belongs to whoever typed it, so an account waiting at this
    address may have been made by someone else to get in later. Google's word settles who the owner is:
    the password set before, every device signed in with it and any reset link stop working.
    """
    user = db.scalar(select(User).where(User.google_sub == who["sub"]))
    if user is not None:
        return user, False
    if not who["email_verified"]:
        return None, False  # an address Google has not checked could belong to someone else's account
    user = find_user_by_email(db, who["email"])
    if user is not None:
        user.google_sub = who["sub"]  # Google has checked this person owns the address
        unproven = user.email_verified_at is None
        if unproven:
            user.password_hash = oauth.GOOGLE_ONLY
            user.email_verified_at = naive_now()
            db.execute(sql_delete(PasswordReset).where(PasswordReset.user_id == user.id))
            drop_all_devices(db, user)
        return user, unproven
    username = _free_username(db, who["name"], who["email"])
    try:
        display = clean_username(who["name"]) or username
    except HTTPException:
        display = username
    user = User(
        username=username,
        display_name=display[:40],
        email=who["email"],
        password_hash=oauth.GOOGLE_ONLY,
        google_sub=who["sub"],
        email_verified_at=naive_now(),
        key_hash=None,
    )
    db.add(user)
    db.flush()
    return user, False


@router.post("/google/start")
def google_start(request: Request, body: GoogleStartBody, key: str | None = Depends(profile_key)) -> dict[str, str]:
    auth_rate_limiter.check(client_key(request))
    if not oauth.enabled():
        raise AuthError(404, "Google sign-in is not switched on for this app.", "google_unavailable")
    url = oauth.start(_need_key(key), _safe_next(body.next), oauth.redirect_uri(str(request.base_url)))
    return {"url": url}


@router.get("/google/callback", include_in_schema=False)
def google_callback(
    code: str = Query("", max_length=2000),
    state: str = Query("", max_length=200),
    error: str = Query("", max_length=200),
    db: Session = Depends(get_db),
) -> RedirectResponse:
    """Google sends the browser here; the sign-in page then trades the pass for a sign-in.

    Nothing is signed in yet. The browser that *started* this may not be the one that came back: signing
    it in here would let anyone send out a started sign-in as a link and end up inside the account of
    whoever followed it. Only the browser that arrives here holds the pass.
    """
    pending = oauth.take(state) if state else None
    if pending is None:
        return _to_login(error="google_expired")
    if error or not code:
        return _to_login(error="google_cancelled", next=pending.next)
    try:
        who = oauth.identity(code, pending)
    except oauth.GoogleError as failure:
        logger.warning("Google sign-in failed: %s", failure)
        reason = re.sub(r"[^a-z0-9]+", "_", str(failure).lower()).strip("_")[:40] or "unknown"
        return _to_login(error="google_failed", reason=reason, next=pending.next)
    try:
        user, password_off = _google_account(db, who)
        db.commit()
    except IntegrityError:  # the same person came back twice at once: the first one made the account
        db.rollback()
        user, password_off = _google_account(db, who)
        db.commit()
    if user is None:
        return _to_login(error="google_unverified", next=pending.next)
    extra = {"password_off": "1"} if password_off else {}
    return _to_login(signed_in="google", ticket=oauth.issue_ticket(user.id), next=pending.next, **extra)


@router.post("/google/finish")
def google_finish(
    request: Request, body: GoogleFinishBody, key: str | None = Depends(profile_key), db: Session = Depends(get_db)
) -> dict[str, Any]:
    """Back from Google: sign in the browser holding the one-time pass, whatever its key is by now."""
    auth_rate_limiter.check(client_key(request))
    key = _need_key(key)
    user_id = oauth.redeem_ticket(body.ticket)
    user = db.get(User, user_id) if user_id is not None else None
    if user is None:
        raise AuthError(400, "That Google sign-in has expired. Please try again.", "google_expired")
    _release_key(db, key, except_user_id=user.id)
    add_device(db, user, key)
    db.commit()
    return _profile(db, user)


# --- Password reset by email (only when an email provider is configured) ----------------------

RESET_MINUTES = 30


class ForgotBody(BaseModel):
    email: str = Field(max_length=254)


class ResetBody(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(max_length=256)


RESETS_PER_HOUR = 3  # emails to one account


def _reset_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _own_address(request: Request) -> str | None:
    """Where this app lives, for a link that carries a secret.

    Never taken from the request on a real server: the Host header is the sender's to choose, and a reset
    link pointing at their site would hand them the token.
    """
    if settings.public_url:
        return settings.public_url
    if os.getenv("SPACE_HOST"):  # set by Hugging Face Spaces
        return f"https://{os.environ['SPACE_HOST']}"
    if os.getenv("RENDER_EXTERNAL_URL"):  # set by Render
        return os.environ["RENDER_EXTERNAL_URL"].rstrip("/")
    if request.url.hostname in ("localhost", "127.0.0.1", "::1"):
        return str(request.base_url).rstrip("/")
    return None


def _send_reset(to: str, text: str) -> None:
    try:
        mailer.send(to, "Reset your password", text)
    except Exception:
        # Never tell the requester whether the account exists; the operator sees the failure.
        logger.exception("Password reset email could not be sent")


@router.post("/forgot")
def forgot_password(
    body: ForgotBody, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)
) -> dict[str, Any]:
    """Email a single-use reset link (30 minutes). The answer is the same whether or not the email has an account."""
    if not mailer.enabled():
        raise AuthError(404, "Password reset isn't available on this server.", "reset_unavailable")
    auth_rate_limiter.check(client_key(request))
    base = _own_address(request)
    if base is None:
        logger.error("Set PRONUNCIATION_COACH_PUBLIC_URL: reset links need the app's own address.")
        raise AuthError(503, "Password reset isn't set up on this server yet.", "reset_unavailable")
    sent = {"sent": True, "detail": "If an account uses that email, a reset link is on its way. It works for 30 minutes."}
    user = find_user_by_email(db, normalize_email(body.email))
    if user is None or user.password_hash is None:
        return sent
    now = naive_now()
    recent = db.scalar(
        select(func.count())
        .select_from(PasswordReset)
        .where(PasswordReset.user_id == user.id, PasswordReset.created_at > now - timedelta(hours=1))
    )
    if (recent or 0) >= RESETS_PER_HOUR:
        return sent  # enough links are on their way; don't fill someone's inbox
    token = secrets.token_urlsafe(32)
    db.add(
        PasswordReset(
            user_id=user.id, token_hash=_reset_hash(token), created_at=now, expires_at=now + timedelta(minutes=RESET_MINUTES)
        )
    )
    db.commit()
    text = (
        f"Someone asked to reset the password for your Vocaly AI account ({user.username}).\n\n"
        f"To choose a new password, open this link within {RESET_MINUTES} minutes:\n{base}/reset?token={token}\n\n"
        "If it wasn't you, ignore this email: your password stays the same."
    )
    # After the answer: waiting for the mail server would give away that the account exists.
    background.add_task(_send_reset, user.email, text)
    return sent


@router.post("/reset")
def reset_password(body: ResetBody, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Set a new password with a reset link's token, then sign out every device."""
    if not mailer.enabled():
        raise AuthError(404, "Password reset isn't available on this server.", "reset_unavailable")
    auth_rate_limiter.check(client_key(request))
    invalid = AuthError(400, "This reset link has expired or was already used. Ask for a new one.", "reset_invalid")
    now = naive_now()
    reset = db.scalar(
        select(PasswordReset).where(
            PasswordReset.token_hash == _reset_hash(body.token), PasswordReset.used_at.is_(None), PasswordReset.expires_at > now
        )
    )
    user = db.get(User, reset.user_id) if reset is not None else None
    if user is None:
        raise invalid
    password_hash = hash_password(check_password_strength(body.password, email=user.email, username=user.username))
    # Taken in one step, so a link opened twice at the same moment still works only once.
    used = db.execute(
        update(PasswordReset)
        .where(PasswordReset.id == reset.id, PasswordReset.used_at.is_(None))
        .values(used_at=now)
        .execution_options(synchronize_session=False)
    ).rowcount
    if not used:
        db.rollback()
        raise invalid
    user.password_hash = password_hash
    user.email_verified_at = user.email_verified_at or now  # the link reached them
    db.execute(sql_delete(PasswordReset).where(PasswordReset.user_id == user.id, PasswordReset.id != reset.id))
    drop_all_devices(db, user)
    login_guard.clear(db, login_guard.subject(user), client_key(request))
    db.commit()
    return {"reset": True}
