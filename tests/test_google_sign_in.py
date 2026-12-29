"""“Continue with Google”: the start, the callback, linking by verified email, and the guards.

Google is replaced by a fake `oauth.identity`; nothing here reaches the network.
"""

from urllib.parse import parse_qs, urlparse

import pytest

from backend import oauth
from backend.api import auth as auth_api
from backend.config import settings
from tests.conftest import OTHER_KEY, PROFILE_KEY

PASSWORD = "correct horse battery"
SAM = {"sub": "google-sub-1", "email": "sam@example.com", "email_verified": True, "name": "Sam Lee"}


@pytest.fixture(autouse=True)
def google_on(monkeypatch):
    monkeypatch.setattr(auth_api.auth_rate_limiter, "limit", 1000)
    auth_api.auth_rate_limiter.reset()
    object.__setattr__(settings, "google_client_id", "client-id.apps.googleusercontent.com")
    object.__setattr__(settings, "google_client_secret", "client-secret")
    yield
    object.__setattr__(settings, "google_client_id", "")
    object.__setattr__(settings, "google_client_secret", "")


@pytest.fixture
def google_says(monkeypatch):
    """Make the fake Google return `who` for the next sign-in."""
    answers = {}

    def identity(code, pending):
        assert code == "the-code" and pending.verifier
        return dict(answers["who"])

    monkeypatch.setattr(oauth, "identity", identity)
    return lambda who: answers.update(who=who)


def headers(key):
    return {"X-Profile-Key": key}


def start(client, key=PROFILE_KEY, next_path="/interview"):
    response = client.post("/api/auth/google/start", json={"next": next_path}, headers=headers(key))
    assert response.status_code == 200, response.text
    query = parse_qs(urlparse(response.json()["url"]).query)
    return query


def callback(client, state, code="the-code"):
    response = client.get(f"/api/auth/google/callback?code={code}&state={state}", follow_redirects=False)
    assert response.status_code == 303
    location = urlparse(response.headers["location"])
    assert location.path == "/login"
    return parse_qs(location.query)


def sign_in(client, key=PROFILE_KEY):
    """The whole trip: start, Google, back to the sign-in page, which trades the pass."""
    back = callback(client, start(client, key=key)["state"][0])
    done = client.post("/api/auth/google/finish", json={"ticket": back["ticket"][0]}, headers=headers(key))
    assert done.status_code == 200, done.text
    return back


def me(client, key=PROFILE_KEY):
    return client.get("/api/auth/me", headers=headers(key)).json()


def test_health_says_whether_google_is_on(client):
    assert client.get("/health").json()["google_sign_in"] is True
    object.__setattr__(settings, "google_client_secret", "")
    assert client.get("/health").json()["google_sign_in"] is False
    assert client.post("/api/auth/google/start", json={}, headers=headers(PROFILE_KEY)).json()["code"] == "google_unavailable"


def test_start_sends_the_browser_to_google_with_pkce(client):
    query = start(client)
    assert query["client_id"] == ["client-id.apps.googleusercontent.com"]
    assert query["code_challenge_method"] == ["S256"] and query["code_challenge"][0]
    assert query["scope"] == ["openid email profile"]
    assert query["redirect_uri"][0].endswith("/api/auth/google/callback")


def test_a_new_google_user_gets_an_account_and_this_browser_is_signed_in(client, google_says):
    google_says(SAM)
    back = sign_in(client)
    assert back["signed_in"] == ["google"] and back["next"] == ["/interview"] and back["ticket"][0]
    profile = me(client)
    assert profile["account"] is True and profile["email"] == "sam@example.com"
    assert profile["username"] == "sam.lee" and profile["display_name"] == "Sam Lee"
    assert profile["google"] is True and profile["google_only"] is True


def test_the_pass_signs_in_a_browser_whose_key_changed_on_the_way(client, google_says):
    google_says(SAM)
    ticket = callback(client, start(client)["state"][0])["ticket"][0]
    finished = client.post("/api/auth/google/finish", json={"ticket": ticket}, headers=headers(OTHER_KEY))
    assert finished.status_code == 200 and finished.json()["username"] == "sam.lee"
    assert me(client, OTHER_KEY)["account"] is True


def test_a_pass_works_once(client, google_says):
    google_says(SAM)
    ticket = callback(client, start(client)["state"][0])["ticket"][0]
    assert client.post("/api/auth/google/finish", json={"ticket": ticket}, headers=headers(OTHER_KEY)).status_code == 200
    again = client.post("/api/auth/google/finish", json={"ticket": ticket}, headers=headers(OTHER_KEY))
    assert again.status_code == 400 and again.json()["code"] == "google_expired"


def test_a_made_up_or_stale_pass_signs_nobody_in(client, google_says):
    made_up = client.post("/api/auth/google/finish", json={"ticket": "x" * 43}, headers=headers(OTHER_KEY))
    assert made_up.json()["code"] == "google_expired"
    google_says(SAM)
    ticket = callback(client, start(client)["state"][0])["ticket"][0]
    user_id, _ = oauth._tickets[ticket]
    oauth._tickets[ticket] = (user_id, 0.0)  # long gone
    assert client.post("/api/auth/google/finish", json={"ticket": ticket}, headers=headers(OTHER_KEY)).status_code == 400
    assert me(client, OTHER_KEY) == {"account": False}


def test_the_same_google_account_signs_in_again_on_another_device(client, google_says):
    google_says(SAM)
    sign_in(client)
    sign_in(client, key=OTHER_KEY)
    assert me(client, OTHER_KEY)["username"] == "sam.lee"
    assert me(client)["devices"] == 2


def test_starting_a_sign_in_never_signs_in_the_browser_that_started_it(client, google_says):
    """Someone starts a sign-in and sends the Google address to a victim, who follows it."""
    google_says(SAM)
    ticket = callback(client, start(client, key=OTHER_KEY)["state"][0])["ticket"][0]
    assert me(client, OTHER_KEY) == {"account": False}  # the sender gets nothing
    client.post("/api/auth/google/finish", json={"ticket": ticket}, headers=headers(PROFILE_KEY))
    assert me(client)["username"] == "sam.lee" and me(client)["devices"] == 1
    assert me(client, OTHER_KEY) == {"account": False}


def test_a_verified_email_takes_over_an_account_nobody_proved_was_theirs(client, google_says):
    client.post(
        "/api/auth/register",
        json={"email": "sam@example.com", "password": PASSWORD, "username": "Sam"},
        headers=headers(OTHER_KEY),
    )
    google_says(SAM)
    back = sign_in(client)
    assert back["password_off"] == ["1"]
    profile = me(client)
    assert profile["username"] == "Sam" and profile["google"] is True and profile["google_only"] is True
    # Whoever typed this address at sign-up may not be its owner: their password and device are out.
    assert me(client, OTHER_KEY) == {"account": False}
    login = client.post("/api/auth/login", json={"identifier": "Sam", "password": PASSWORD}, headers=headers(OTHER_KEY))
    assert login.status_code == 401 and login.json()["code"] == "use_google"


def test_a_password_added_after_google_keeps_working(client, google_says):
    google_says(SAM)
    sign_in(client)
    client.post("/api/auth/password", json={"current_password": "", "new_password": PASSWORD}, headers=headers(PROFILE_KEY))
    assert "password_off" not in sign_in(client, key=OTHER_KEY)
    assert me(client)["google_only"] is False and me(client)["devices"] == 2


def test_an_unverified_email_never_takes_over_an_account(client, google_says):
    client.post(
        "/api/auth/register",
        json={"email": "sam@example.com", "password": PASSWORD, "username": "Sam"},
        headers=headers(OTHER_KEY),
    )
    google_says({**SAM, "email_verified": False})
    back = callback(client, start(client)["state"][0])
    assert back["error"] == ["google_unverified"]
    assert me(client) == {"account": False}


def test_a_state_works_once_and_a_made_up_one_never(client, google_says):
    google_says(SAM)
    state = start(client)["state"][0]
    callback(client, state)
    assert callback(client, state)["error"] == ["google_expired"]
    assert callback(client, "made-up-state")["error"] == ["google_expired"]


def test_cancelling_at_google_comes_back_with_a_message(client):
    state = start(client)["state"][0]
    response = client.get(f"/api/auth/google/callback?error=access_denied&state={state}", follow_redirects=False)
    assert parse_qs(urlparse(response.headers["location"]).query)["error"] == ["google_cancelled"]


def test_a_failure_at_google_is_reported_not_raised(client, monkeypatch):
    def broken(code, pending):
        raise oauth.GoogleError("token endpoint said no")

    monkeypatch.setattr(oauth, "identity", broken)
    back = callback(client, start(client)["state"][0])
    assert back["error"] == ["google_failed"] and back["reason"] == ["token_endpoint_said_no"]


def test_google_s_own_refusal_becomes_the_reason(monkeypatch):
    class Answer:
        status_code = 401

        def json(self):
            return {"error": "invalid_client", "error_description": "Unauthorized"}

    class Client:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def post(self, url, data):
            assert data["code_verifier"] == "v" and data["grant_type"] == "authorization_code"
            return Answer()

    monkeypatch.setattr(oauth.httpx, "Client", Client)
    pending = oauth.Pending(key="k", next="/practice", verifier="v", redirect_uri="https://x/cb", expires=0)
    with pytest.raises(oauth.GoogleError, match="^invalid_client$"):
        oauth.identity("code", pending)


@pytest.mark.parametrize("unsafe", ["https://evil.example/", "//evil.example/", "/api/auth/me", "practice"])
def test_next_never_leaves_the_app(client, google_says, unsafe):
    google_says(SAM)
    assert callback(client, start(client, next_path=unsafe)["state"][0])["next"] == ["/practice"]


def test_a_google_only_account_is_told_to_use_google_and_can_add_a_password(client, google_says):
    google_says(SAM)
    sign_in(client)
    wrong = client.post("/api/auth/login", json={"identifier": "sam.lee", "password": "anything at all"}, headers=headers(OTHER_KEY))
    assert wrong.status_code == 401 and wrong.json()["code"] == "use_google"
    added = client.post(
        "/api/auth/password", json={"current_password": "", "new_password": PASSWORD}, headers=headers(PROFILE_KEY)
    )
    assert added.status_code == 200 and added.json()["google_only"] is False
    login = client.post("/api/auth/login", json={"identifier": "sam.lee", "password": PASSWORD}, headers=headers(OTHER_KEY))
    assert login.status_code == 200


def test_a_google_only_account_can_be_deleted_without_a_password(client, google_says):
    google_says(SAM)
    sign_in(client)
    assert client.post("/api/auth/delete", json={"password": ""}, headers=headers(PROFILE_KEY)).json() == {"deleted": True}
    assert me(client) == {"account": False}


def test_usernames_from_google_names_do_not_collide(client, google_says):
    google_says(SAM)
    sign_in(client)
    google_says({**SAM, "sub": "google-sub-2", "email": "other.sam@example.com"})
    sign_in(client, key=OTHER_KEY)
    assert me(client, OTHER_KEY)["username"] == "sam.lee2"
