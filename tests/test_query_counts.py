"""How many times a page asks the database, what it reads, the indexes behind it, and the progress cache."""

import json
from contextlib import contextmanager
from datetime import timedelta

import pytest
from sqlalchemy import create_engine, event, inspect, text

from backend import progress_cache
from backend.api import auth as auth_api
from backend.database import (
    Base,
    BaselineRecording,
    ListenerAnswer,
    ListenerClip,
    PronunciationRecord,
    Share,
    ShareComment,
    User,
    init_db,
    naive_now,
)
from tests.conftest import PROFILE_KEY, wav_bytes

MINE = {"X-Profile-Key": PROFILE_KEY}


@pytest.fixture(autouse=True)
def account(client, monkeypatch):
    monkeypatch.setattr(auth_api.auth_rate_limiter, "limit", 1000)
    progress_cache.clear()
    body = {"email": "sam@example.com", "password": "correct horse battery", "username": "Sam"}
    assert client.post("/api/auth/register", json=body, headers=MINE).status_code == 200


@contextmanager
def queries(session_factory):
    seen = []

    def note(_conn, _cursor, statement, *_rest):
        seen.append(statement)

    engine = session_factory.kw["bind"]
    event.listen(engine, "before_cursor_execute", note)
    try:
        yield seen
    finally:
        event.remove(engine, "before_cursor_execute", note)


def add_clips(session_factory, count):
    now = naive_now()
    with session_factory() as db:
        for n in range(count):
            clip = ListenerClip(
                user_id=1, target_text="hello world", audio=b"x" * 1000, consent_at=now, expires_at=now + timedelta(days=5)
            )
            db.add(clip)
            db.flush()
            words = [{"word": "hello", "heard": n % 2 == 0, "as": None}, {"word": "world", "heard": True, "as": None}]
            db.add(ListenerAnswer(clip_id=clip.id, listener_id=1, words_total=2, words_heard=1, words=json.dumps(words)))
        db.commit()


def reads_a_recording(statements):
    return [s for s in statements if s.lstrip().startswith("SELECT") and ".audio AS" in s]


def test_the_clip_list_asks_as_often_for_ten_as_for_one(client, session_factory):
    counts = []
    for more in (1, 9):
        add_clips(session_factory, more)
        with queries(session_factory) as seen:
            body = client.get("/api/listeners/Sam/clips", headers=MINE).json()
        counts.append(len(seen))
        assert reads_a_recording(seen) == []
    assert len(body["clips"]) == 10 and all(clip["active"] for clip in body["clips"])
    assert counts[0] == counts[1]


def test_lists_never_read_the_recordings_themselves(client, session_factory):
    now = naive_now()
    with session_factory() as db:
        db.add(PronunciationRecord(id=7, user_id=1, target_text="hi", transcribed_text="hi", score=80, accuracy=80))
        db.add(BaselineRecording(user_id=1, round=0, sentence_index=0, score=70, audio=b"wav", audio_type="audio/wav"))
        db.add(Share(id=3, token_hash="t", user_id=1, record_id=7, audio=b"wav", snapshot="{}", consent_at=now, expires_at=now + timedelta(days=1)))
        db.flush()
        db.add_all([ShareComment(share_id=3, record_id=7, text="Good"), ShareComment(share_id=3, record_id=7, text="Better")])
        db.commit()
    with queries(session_factory) as seen:
        baseline = client.get("/api/baseline/Sam", headers=MINE).json()
        shares = client.get("/api/shares/Sam", headers=MINE).json()["shares"]
    assert baseline["stored_audio"] == 1 and shares[0]["comments"] == 2 and shares[0]["active"] is True
    assert reads_a_recording(seen) == []
    assert client.get("/api/baseline/Sam/audio/1", headers=MINE).content == b"wav"  # still played when asked for


def attempt(client):
    return client.post(
        "/api/evaluate", files={"audio": ("clip.wav", wav_bytes(), "audio/wav")},
        data={"target_text": "Hello world", "username": "Sam"}, headers=MINE,
    ).json()


def test_progress_is_worked_out_once_until_something_changes(client, session_factory):
    assert attempt(client)["saved"] is True
    first = client.get("/api/analytics/Sam", headers=MINE).json()
    with queries(session_factory) as seen:
        again = client.get("/api/analytics/Sam", headers=MINE).json()
        client.get("/api/journey/Sam", headers=MINE)
    assert again == first and first["total_practice_sessions"] == 1
    # Finding and checking the account stays live; the attempts are read at most once more, for the journey.
    assert len([s for s in seen if "pronunciation_records" in s]) <= 1

    attempt(client)
    assert client.get("/api/analytics/Sam", headers=MINE).json()["total_practice_sessions"] == 2  # at once
    assert client.get("/api/journey/Sam", headers=MINE).json()["attempts"] == 2
    client.delete("/api/history/Sam", headers=MINE)
    assert client.get("/api/analytics/Sam", headers=MINE).json()["total_practice_sessions"] == 0


def test_an_answer_read_before_a_save_is_not_kept(session_factory):
    with session_factory() as db:
        def slow():
            progress_cache.forget(db, 1)  # an attempt is saved while this is being read
            return ["old"]

        assert progress_cache.remember(db, 1, "x", slow) == ["old"]
        assert progress_cache.remember(db, 1, "x", lambda: ["new"]) == ["new"]
        assert progress_cache.remember(db, 1, "x", lambda: ["newer"]) == ["new"]


def test_a_caller_cannot_change_what_is_kept(session_factory):
    with session_factory() as db:
        progress_cache.remember(db, 1, "y", lambda: {"a": [1]})
        progress_cache.remember(db, 1, "y", dict)["a"].append(2)
        assert progress_cache.remember(db, 1, "y", dict) == {"a": [1]}


NEW_INDEXES = {
    "users": {"ix_users_username_lower"},
    "shares": {"ix_shares_record", "ix_shares_stored_until"},
    "share_comments": {"ix_share_comments_share"},
    "listener_clips": {"ix_listener_clips_record", "ix_listener_clips_stored_until"},
}


def test_an_existing_database_gets_the_new_columns_and_indexes_and_starts_twice(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    Base.metadata.create_all(engine)
    with engine.begin() as conn:  # back to how the last version left it
        for names in NEW_INDEXES.values():
            for name in names:
                conn.execute(text(f"DROP INDEX {name}"))
        conn.execute(text("DROP TABLE login_throttle"))
        conn.execute(text("ALTER TABLE user_keys DROP COLUMN last_seen_at"))
        conn.execute(text("ALTER TABLE users DROP COLUMN email_verified_at"))
        conn.execute(text("INSERT INTO users (id, username) VALUES (1, 'kept')"))
    for _ in range(2):
        assert init_db(engine) is True
    with engine.connect() as conn:
        names = set(conn.execute(text("SELECT name FROM sqlite_master WHERE type = 'index'")).scalars())
        assert conn.execute(text("SELECT username FROM users")).scalars().all() == ["kept"]
        plan = " ".join(str(row) for row in conn.execute(text("EXPLAIN QUERY PLAN SELECT id FROM users WHERE lower(username) = 'sam'")))
    assert set().union(*NEW_INDEXES.values()) <= names
    assert "ix_users_username_lower" in plan
    assert "last_seen_at" in {c["name"] for c in inspect(engine).get_columns("user_keys")}
    assert User.__table__.c.email_verified_at is not None
    engine.dispose()
