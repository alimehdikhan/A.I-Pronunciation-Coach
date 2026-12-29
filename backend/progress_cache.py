"""Keeps a learner's worked-out numbers for a minute, so moving between pages doesn't work them out again.

Progress, Journey, Coach and the profile all start from the same few hundred rows. The first of them to
ask does the reading; the others reuse it. Saving, re-checking or deleting anything calls `forget`, so a
learner sees a new attempt at once. The time limit only matters where that can't reach: a second server
process, and numbers that depend on today's date.

In memory, per process, and bounded.
"""

from __future__ import annotations

import copy
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from typing import Any, TypeVar

from sqlalchemy.orm import Session

from backend.observability import CACHE

T = TypeVar("T")

SECONDS = 60.0
MAX_LEARNERS = 500

_entries: OrderedDict[tuple[str, int], dict[Any, tuple[float, Any]]] = OrderedDict()
_versions: dict[tuple[str, int], int] = {}
_lock = threading.Lock()


def _copy(value: Any) -> Any:
    """A copy the caller may change. Rows (tuples, dates, numbers) can't be changed, so only their list is copied."""
    if isinstance(value, list) and not any(isinstance(item, (dict, list)) for item in value):
        return list(value)
    return copy.deepcopy(value)


def _learner(db: Session, user_id: int) -> tuple[str, int]:
    return str(db.get_bind().url), user_id


def remember(db: Session, user_id: int, what: Any, work_out: Callable[[], T]) -> T:
    """`work_out()`, or its answer from the last minute. Callers get their own copy."""
    learner, now = _learner(db, user_id), time.monotonic()
    with _lock:
        found = _entries.get(learner, {}).get(what)
        version = _versions.get(learner, 0)
        if found is not None and found[0] > now:
            _entries.move_to_end(learner)
    if found is not None and found[0] > now:
        CACHE.labels("hit").inc()
        return _copy(found[1])
    CACHE.labels("miss").inc()
    answer = work_out()
    kept = _copy(answer)
    with _lock:
        # Something was saved while this was being read: the answer may already be old, so don't keep it.
        if _versions.get(learner, 0) == version:
            _entries.setdefault(learner, {})[what] = (now + SECONDS, kept)
            _entries.move_to_end(learner)
            while len(_entries) > MAX_LEARNERS:
                _entries.popitem(last=False)
    return answer


def forget(db: Session, user_id: int) -> None:
    """The learner's data changed (call after the commit)."""
    learner = _learner(db, user_id)
    with _lock:
        _entries.pop(learner, None)
        if len(_versions) >= 20 * MAX_LEARNERS:  # start over rather than grow for ever
            _entries.clear()
            _versions.clear()
        _versions[learner] = _versions.get(learner, 0) + 1


def clear() -> None:
    with _lock:
        _entries.clear()
