"""Password guessing, sign-ins that expire, password hashes, and who may open an old guest profile."""

import dataclasses
import hashlib
from datetime import timedelta

import pytest
from sqlalchemy import select, update

from backend import login_guard, mailer
from backend.api import auth as auth_api
from backend.config import settings
from backend.database import LoginThrottle, PronunciationRecord, User, UserKey, naive_now
from backend.security import AuthError, check_password_strength, hash_password, needs_rehash, verify_password
from tests.conftest import OTHER_KEY, PROFILE_KEY, wav_bytes

PASSWORD = "correct horse battery"


@pytest.fixture(autouse=True)
def loose_address_limit(monkeypatch):
    monkeypatch.setattr(auth_api.auth_rate_limiter, "limit", 1000)
    auth_api.auth_rate_limiter.reset()


@pytest.fixture
def accounts_required():
    object.__setattr__(settings, "require_account", True)
    yield
    object.__setattr__(settings, "require_account", False)


def headers(key):
    return {"X-Profile-Key": key}


def key(n):
    return f"device-{n:03d}-" + "k" * 32


def register(client, profile_key=PROFILE_KEY, email="sam@example.com", username="Sam", password=PASSWORD):
    return client.post(
        "/api/auth/register", json={"email": email, "password": password, "username": username}, headers=headers(profile_key)
    )


def login(client, password=PASSWORD, profile_key=OTHER_KEY, identifier="sam@example.com"):
    return client.post("/api/auth/login", json={"identifier": identifier, "password": password}, headers=headers(profile_key))


def me(client, profile_key=PROFILE_KEY):
    return client.get("/api/auth/me", headers=headers(profile_key)).json()


def attempt(client, username, profile_key=PROFILE_KEY):
    return client.post(
        "/api/evaluate",
        files={"audio": ("clip.wav", wav_bytes(), "audio/wav")},
        data={"target_text": "Hello world", "username": username},
        headers=headers(profile_key),
    )


# --- Guessing ---------------------------------------------------------------------


def test_guessing_one_account_has_to_wait_even_with_the_right_password(client, session_factory):
    register(client)
    assert [login(client, f"wrong guess {n}").status_code for n in range(5)] == [401] * 5
    refused = login(client)
    assert refused.status_code == 429 and refused.json()["code"] == "too_many_attempts"
    assert 0 < int(refused.headers["retry-after"]) <= 31
    # A device that is already signed in carries on.
    assert me(client)["account"] is True

    with session_factory() as db:
        db.execute(update(LoginThrottle).values(locked_until=naive_now() - timedelta(seconds=1)))
        db.commit()
    assert login(client).status_code == 200
    with session_factory() as db:
        assert db.scalars(select(LoginThrottle)).all() == []  # the right password clears the count


def test_guessing_from_many_addresses_is_counted_too(session_factory):
    with session_factory() as db:
        for n in range(20):
            login_guard.begin(db, "user:1", f"10.0.0.{n}")
        with pytest.raises(Exception) as caught:
            login_guard.begin(db, "user:1", "10.0.0.99")
        assert caught.value.status_code == 429
        login_guard.begin(db, "user:2", "10.0.0.99")  # another account is not affected


def test_the_wait_doubles_and_stops_at_fifteen_minutes(session_factory):
    waits = []
    with session_factory() as db:
        for _ in range(12):
            login_guard.begin(db, "user:1", "10.0.0.1")
            until = db.scalar(select(LoginThrottle.locked_until).where(LoginThrottle.locked_until.is_not(None)))
            if until:
                waits.append(round((until - naive_now()).total_seconds()))
            db.execute(update(LoginThrottle).values(locked_until=None))
            db.commit()
    assert waits[:4] == [30, 60, 120, 240] and max(waits) <= 900


def test_a_quiet_hour_starts_the_count_again(session_factory):
    with session_factory() as db:
        for _ in range(4):
            login_guard.begin(db, "user:1", "10.0.0.1")
        db.execute(update(LoginThrottle).values(last_at=naive_now() - timedelta(hours=2)))
        db.commit()
        login_guard.begin(db, "user:1", "10.0.0.1")
        assert set(db.scalars(select(LoginThrottle.failures))) == {1}
        db.execute(update(LoginThrottle).values(last_at=naive_now() - timedelta(days=2)))
        assert login_guard.purge(db) == 2


def test_an_unknown_name_waits_like_a_real_one(client):
    codes = [login(client, "wrong guess", identifier="nobody").status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]


def test_the_current_password_cannot_be_guessed_from_a_signed_in_device(client):
    register(client)
    body = {"current_password": "not this one", "new_password": "a brand new password"}
    codes = [client.post("/api/auth/password", json=body, headers=headers(PROFILE_KEY)).status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]
    assert client.post("/api/auth/delete", json={"password": PASSWORD}, headers=headers(PROFILE_KEY)).status_code == 429


# --- Hashes and password rules ------------------------------------------------------


def test_an_older_hash_still_works_and_is_replaced_at_sign_in(client, session_factory):
    register(client)
    salt = b"0123456789abcdef"
    old = hashlib.scrypt(PASSWORD.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    stored = f"scrypt$16384${salt.hex()}${old.hex()}"
    assert verify_password(PASSWORD, stored) and not verify_password("something else", stored) and needs_rehash(stored)
    with session_factory() as db:
        db.execute(update(User).values(password_hash=stored))
        db.commit()

    assert login(client).status_code == 200
    with session_factory() as db:
        fresh = db.scalar(select(User.password_hash))
    assert fresh != stored and not needs_rehash(fresh) and verify_password(PASSWORD, fresh)


def test_accents_typed_on_another_system_still_match():
    composed, separate = "caf" + chr(0xE9) + " au lait", "cafe" + chr(0x301) + " au lait"
    assert composed != separate and verify_password(composed, hash_password(separate))


@pytest.mark.parametrize("stored", [None, "", "google", "scrypt$", "scrypt$x$y$z", "bcrypt$1$2$3"])
def test_a_missing_or_broken_hash_matches_nothing(stored):
    assert verify_password("anything", stored) is False


@pytest.mark.parametrize(
    "password",
    [
        "short-one", "Password2024!", "P@ssw0rd!!11", "letmein12345", "abcdefghijkl", "0987654321", "qwertyuiop",
        "abc1abc1abc1", "bad" + chr(0xD800) + "surrogate",
    ],
)
def test_decorated_common_passwords_are_refused(password):
    with pytest.raises(AuthError) as caught:
        check_password_strength(password)
    assert caught.value.code == "weak_password"


@pytest.mark.parametrize("password", ["violet-harbour-lamp", "mera naam sam hai", "9f3kQz!t7Lw2", "password manager made this"])
def test_good_passwords_are_accepted(password):
    assert check_password_strength(password) == password


def test_a_new_password_must_be_new_and_not_the_username(client):
    register(client, username="harbourlight")
    for new in (PASSWORD, "harbourlight-99-x"):
        answer = client.post(
            "/api/auth/password", json={"current_password": PASSWORD, "new_password": new}, headers=headers(PROFILE_KEY)
        )
        assert answer.status_code == 400 and answer.json()["code"] == "weak_password"


# --- Devices ----------------------------------------------------------------------


def test_a_device_left_unused_is_signed_out(client, session_factory):
    register(client)
    login(client)
    with session_factory() as db:
        long_ago = naive_now() - timedelta(days=settings.session_days + 1)
        db.execute(update(UserKey).where(UserKey.id == 1).values(last_seen_at=long_ago))
        db.commit()
    assert me(client) == {"account": False}
    assert client.get("/api/history/Sam", headers=headers(PROFILE_KEY)).status_code == 403
    assert me(client, OTHER_KEY)["devices"] == 1
    assert login(client, profile_key=PROFILE_KEY).json()["devices"] == 2  # the same browser can come back


def test_using_a_device_keeps_it_signed_in(client, session_factory):
    register(client)
    for before in (None, naive_now() - timedelta(days=30)):  # None: signed in before sign-ins expired
        with session_factory() as db:
            db.execute(update(UserKey).values(last_seen_at=before))
            db.commit()
        assert me(client)["account"] is True
        with session_factory() as db:
            assert naive_now() - db.scalar(select(UserKey.last_seen_at)) < timedelta(minutes=1)


def test_signing_out_the_other_devices(client):
    register(client)
    login(client)
    assert me(client)["devices"] == 2
    assert client.post("/api/auth/logout-others", headers=headers(PROFILE_KEY)).json()["devices"] == 1
    assert me(client)["account"] is True and me(client, OTHER_KEY) == {"account": False}
    assert client.post("/api/auth/logout-others", headers=headers(OTHER_KEY)).status_code == 401


def test_only_the_latest_devices_stay_signed_in(client):
    register(client)
    for n in range(20):
        assert login(client, profile_key=key(n)).status_code == 200
    assert me(client, key(19))["devices"] == 20
    assert me(client) == {"account": False}  # the oldest made room


# --- Names ------------------------------------------------------------------------


def test_names_that_differ_only_in_capitals_are_the_same_name(client):
    register(client, username="Sam")
    assert client.get("/api/auth/available", params={"username": "sAM"}).json()["available"] is False
    clash = register(client, OTHER_KEY, "other@example.com", "SAM")
    assert clash.status_code == 409 and clash.json()["code"] == "username_taken"
    # Changing your own capitals is fine.
    assert client.patch("/api/auth/me", json={"username": "SAM"}, headers=headers(PROFILE_KEY)).json()["username"] == "SAM"


def test_checking_names_does_not_use_up_sign_in_tries(client, monkeypatch):
    monkeypatch.setattr(auth_api.auth_rate_limiter, "limit", 2)
    for n in range(6):
        assert client.get("/api/auth/available", params={"username": f"name{n}"}).status_code == 200
    assert register(client).status_code == 200


def test_account_answers_are_not_cached(client):
    assert client.get("/api/auth/me").headers["cache-control"] == "no-store"


# --- Who may open what --------------------------------------------------------------


def test_a_signed_in_learner_cannot_claim_an_old_guest_profile(client, accounts_required, session_factory):
    with session_factory() as db:
        guest = User(username="OldGuest")  # from before profile keys: nobody has claimed it
        guest.records.append(PronunciationRecord(target_text="private words", transcribed_text="x", score=50, accuracy=50))
        db.add(guest)
        db.commit()
    register(client)
    for path in ("/api/history/OldGuest", "/api/analytics/OldGuest", "/api/journey/OldGuest"):
        answer = client.get(path, headers=headers(PROFILE_KEY))
        assert answer.status_code == 403 and answer.json()["code"] == "profile_locked", path


def test_practice_under_a_name_changed_on_another_device_is_kept(client, accounts_required, session_factory):
    register(client)
    login(client)
    client.patch("/api/auth/me", json={"username": "Samuel"}, headers=headers(PROFILE_KEY))
    assert attempt(client, "Sam", OTHER_KEY).json()["saved"] is True  # this device still uses the old name
    assert me(client)["attempts"] == 1
    with session_factory() as db:
        assert db.scalars(select(User.username)).all() == ["Samuel"]


# --- Reset links ------------------------------------------------------------------


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    configured = dataclasses.replace(settings, smtp_host="smtp.test", mail_from="coach@example.com", public_url="")
    monkeypatch.setattr(mailer, "settings", configured)
    monkeypatch.setattr(auth_api, "settings", configured)
    monkeypatch.setattr(mailer, "send", lambda to, subject, body: sent.append(body))
    monkeypatch.delenv("SPACE_HOST", raising=False)
    monkeypatch.delenv("RENDER_EXTERNAL_URL", raising=False)
    return sent


def test_a_reset_link_never_points_where_the_request_says(client, outbox, monkeypatch):
    register(client)
    forged = client.post("/api/auth/forgot", json={"email": "sam@example.com"}, headers={"Host": "evil.example"})
    assert forged.status_code == 503 and outbox == []
    monkeypatch.setenv("SPACE_HOST", "coach.hf.space")
    client.post("/api/auth/forgot", json={"email": "sam@example.com"}, headers={"Host": "evil.example"})
    assert "https://coach.hf.space/reset?token=" in outbox[0] and "evil" not in outbox[0]


def test_one_inbox_gets_at_most_three_links_an_hour(client, outbox, monkeypatch):
    monkeypatch.setenv("SPACE_HOST", "coach.hf.space")
    register(client)
    answers = [client.post("/api/auth/forgot", json={"email": "sam@example.com"}).json() for _ in range(5)]
    assert len(outbox) == 3 and all(answer == answers[0] for answer in answers)


def test_old_counts_are_dropped_while_the_server_runs(session_factory, monkeypatch):
    monkeypatch.setattr(login_guard, "_purged_at", float("-inf"))
    with session_factory() as db:
        db.add(LoginThrottle(key="old", failures=3, last_at=naive_now() - timedelta(days=2)))
        db.commit()
        login_guard.begin(db, "user:1", "1.2.3.4")
        assert db.get(LoginThrottle, "old") is None
        assert db.query(LoginThrottle).count() == 2  # the try that was just made still counts
