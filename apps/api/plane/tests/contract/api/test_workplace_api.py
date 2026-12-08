# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for Variance Workplace on /api/v1/ (plane.api.views.workplace) and Sign in with Workplace
(plane.authentication.views.app.oauth_provider), the two things the AI assistant (MCP server) uses.

Rules under test:
  * the app's own views answer API-token requests on /api/v1/, with the app's rules: private work items stay
    hidden, only members log time, a person sees only the time sheets they may see
  * nothing answers without a token, and a browser session alone doesn't open /api/v1/
  * /users/me/context/ names the token's workspace
  * Sign in with Workplace: sign in first, Allow gives a one-time code, the code and PKCE verifier give an API
    token for that person in that workspace; a used code, a wrong verifier, a wrong client secret, a redirect URI
    that isn't registered and Deny all fail; it is off without its settings
  * the AI connections page lists and disconnects those tokens
"""

import base64
import hashlib
import secrets
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import pytest
from django.test import Client, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import (
    APIToken,
    Issue,
    IssueAssignee,
    IssueWorkLog,
    Project,
    ProjectMember,
    State,
    User,
    WorkspaceMember,
)

CLIENT_ID = "workplace-mcp"
CLIENT_SECRET = "s3cret-for-tests"
REDIRECT_URI = "https://mcp.example.com/http/auth/callback"
OAUTH_SETTINGS = {
    "MCP_OAUTH_CLIENT_ID": CLIENT_ID,
    "MCP_OAUTH_CLIENT_SECRET": CLIENT_SECRET,
    "MCP_OAUTH_REDIRECT_URIS": [REDIRECT_URI],
    "MCP_OAUTH_TOKEN_DAYS": 90,
    "MCP_OAUTH_APP_NAME": "AI assistant",
}


def _user(workspace, first_name, role=15):
    uid = uuid4().hex[:8]
    user = User.objects.create(
        email=f"{first_name.lower()}-{uid}@plane.so",
        username=f"{first_name.lower()}_{uid}",
        first_name=first_name,
        last_name="Test",
        display_name=first_name.lower(),
    )
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    return user


def _token_client(user, workspace=None):
    token = APIToken.objects.create(user=user, workspace=workspace, label="test", token=f"tok-{uuid4().hex}")
    client = APIClient()
    client.credentials(HTTP_X_API_KEY=token.token)
    return client


def _times(minutes):
    ended = timezone.now() - timedelta(hours=1)
    return {"started_at": (ended - timedelta(minutes=minutes)).isoformat(), "ended_at": ended.isoformat()}


@pytest.fixture
def setup(db, workspace, create_user):
    people = {
        "admin": create_user,  # workspace admin
        "member": _user(workspace, "Hiral"),
        "other": _user(workspace, "Vijay"),
        "outsider": _user(workspace, "Outsider"),
    }
    project = Project.objects.create(
        name="Power Layout", identifier="POWER", workspace=workspace, created_by=create_user,
        is_time_tracking_enabled=True,
    )
    state = State.objects.create(name="Todo", project=project, workspace=workspace, group="backlog", default=True)
    State.objects.create(name="In Progress", project=project, workspace=workspace, group="started")
    State.objects.create(name="Completed", project=project, workspace=workspace, group="completed")
    mine = Issue.objects.create(name="Member's task", workspace=workspace, project=project, state=state)
    theirs = Issue.objects.create(name="Other's task", workspace=workspace, project=project, state=state)
    for who, role in (("admin", 20), ("member", 15), ("other", 15)):
        ProjectMember.objects.create(project=project, member=people[who], role=role, is_active=True)
    IssueAssignee.objects.create(issue=mine, assignee=people["member"], project=project)
    IssueAssignee.objects.create(issue=theirs, assignee=people["other"], project=project)
    return {
        "workspace": workspace,
        "people": people,
        "clients": {name: _token_client(user, workspace) for name, user in people.items()},
        "project": project,
        "mine": mine,
        "theirs": theirs,
    }


def _v1(setup, path):
    return f"/api/v1/workspaces/{setup['workspace'].slug}/{path}"


def _worklogs_url(setup, issue):
    return _v1(setup, f"projects/{setup['project'].id}/work-items/{issue.id}/worklogs/")


# ---------------------------------------------------------------- the app's views on /api/v1/


@pytest.mark.contract
def test_member_logs_time_with_their_token(setup):
    payload = {"description": "wired the zip export", "duration": 60, **_times(90), "hours_type": "extra"}
    response = setup["clients"]["member"].post(_worklogs_url(setup, setup["mine"]), payload, format="json")
    assert response.status_code == status.HTTP_201_CREATED, response.content
    body = response.json()
    assert body["duration"] == 60
    assert body["hours_type"] == "extra"
    assert body["timesheet_no"].startswith("TIME-BILLING-")
    assert body["logged_by"]["id"] == str(setup["people"]["member"].id)

    listed = setup["clients"]["member"].get(_worklogs_url(setup, setup["mine"]))
    assert listed.status_code == status.HTTP_200_OK
    assert [entry["id"] for entry in listed.json()] == [body["id"]]


@pytest.mark.contract
def test_private_work_items_stay_hidden_through_the_api(setup):
    # someone else's assigned task: as if it didn't exist
    response = setup["clients"]["member"].post(
        _worklogs_url(setup, setup["theirs"]), {"description": "x", **_times(30)}, format="json"
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND
    # not a project member: refused
    response = setup["clients"]["outsider"].get(_worklogs_url(setup, setup["mine"]))
    assert response.status_code in (status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)


@pytest.mark.contract
def test_no_token_no_access_and_a_session_is_not_enough(setup):
    anonymous = APIClient()
    assert anonymous.get(_v1(setup, "timesheet/")).status_code in (401, 403)
    session = APIClient()
    session.force_login(setup["people"]["member"])
    assert session.get(_v1(setup, "timesheet/")).status_code in (401, 403)


@pytest.mark.contract
def test_timer_runs_through_the_api(setup):
    client = setup["clients"]["member"]
    started = client.post(_v1(setup, f"projects/{setup['project'].id}/work-items/{setup['mine'].id}/worklog-timer/"))
    assert started.status_code == status.HTTP_201_CREATED, started.content
    assert started.json()["is_running"] is True
    # the task moved to In Progress
    setup["mine"].refresh_from_db()
    assert setup["mine"].state.name == "In Progress"

    current = client.get(_v1(setup, "worklog-timer/"))
    assert current.json()["timer"]["issue"]["id"] == str(setup["mine"].id)
    assert client.post(_v1(setup, "worklog-timer/stop/")).json()["is_running"] is False

    saved = client.post(
        _v1(setup, "worklog-timer/save/"), {"description": "done", "status": "completed"}, format="json"
    )
    assert saved.status_code == status.HTTP_201_CREATED, saved.content
    assert client.get(_v1(setup, "worklog-timer/")).json()["timer"] is None
    setup["mine"].refresh_from_db()
    assert setup["mine"].state.name == "Completed"
    assert IssueWorkLog.objects.filter(issue=setup["mine"], logged_by=setup["people"]["member"]).count() == 1


@pytest.mark.contract
def test_timesheet_shows_own_time_and_refuses_others(setup):
    setup["clients"]["member"].post(
        _worklogs_url(setup, setup["mine"]), {"description": "mine", **_times(30)}, format="json"
    )
    setup["clients"]["other"].post(
        _worklogs_url(setup, setup["theirs"]), {"description": "theirs", **_times(45)}, format="json"
    )
    mine = setup["clients"]["member"].get(_v1(setup, "timesheet/"))
    assert mine.status_code == status.HTTP_200_OK, mine.content
    assert [row["description"] for row in mine.json()["results"]] == ["mine"]

    refused = setup["clients"]["member"].get(
        _v1(setup, "timesheet/"), {"person": str(setup["people"]["other"].id)}
    )
    assert refused.status_code == status.HTTP_403_FORBIDDEN
    # a workspace admin sees everyone's
    everyone = setup["clients"]["admin"].get(_v1(setup, "timesheet/"), {"person": "all"})
    assert sorted(row["description"] for row in everyone.json()["results"]) == ["mine", "theirs"]


@pytest.mark.contract
def test_context_names_the_tokens_workspace(setup):
    response = setup["clients"]["member"].get("/api/v1/users/me/context/")
    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert body["user"]["id"] == str(setup["people"]["member"].id)
    assert body["workspace"]["slug"] == setup["workspace"].slug
    assert [w["slug"] for w in body["workspaces"]] == [setup["workspace"].slug]


@pytest.mark.contract
def test_context_refuses_a_token_for_a_workspace_its_owner_left(setup):
    client = setup["clients"]["member"]
    WorkspaceMember.objects.filter(member=setup["people"]["member"]).update(is_active=False)
    assert client.get("/api/v1/users/me/context/").status_code == status.HTTP_403_FORBIDDEN


# ---------------------------------------------------------------- Sign in with Workplace


def _pkce():
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    return verifier, challenge


def _authorize_params(challenge, **overrides):
    return {
        "response_type": "code",
        "client_id": CLIENT_ID,
        "redirect_uri": REDIRECT_URI,
        "state": "txn-123",
        "scope": "read write",
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        **overrides,
    }


def _allow(user, challenge, decision="allow", workspace=None):
    """Signs `user` in, opens the Allow page and presses the button. Returns the redirect's query."""
    browser = Client()
    browser.force_login(user)
    page = browser.get("/auth/o/authorize-app/", _authorize_params(challenge))
    assert page.status_code == 200, page.content
    request_id = page.context["request_id"]
    response = browser.post(
        "/auth/o/authorize-app/",
        {"request": request_id, "decision": decision, "workspace": workspace or page.context["workspaces"][0].slug},
    )
    assert response.status_code == 302, response.content
    location = urlsplit(response["Location"])
    assert f"{location.scheme}://{location.netloc}{location.path}" == REDIRECT_URI
    return {key: values[0] for key, values in parse_qs(location.query).items()}


def _exchange(code, verifier, secret=CLIENT_SECRET, redirect_uri=REDIRECT_URI, basic=True):
    data = {"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri, "code_verifier": verifier}
    extra = {}
    if basic:
        extra["HTTP_AUTHORIZATION"] = "Basic " + base64.b64encode(f"{CLIENT_ID}:{secret}".encode()).decode()
    else:
        data.update(client_id=CLIENT_ID, client_secret=secret)
    return Client().post("/auth/o/token/", data, **extra)


@pytest.mark.contract
@override_settings(**OAUTH_SETTINGS)
def test_sign_in_with_workplace_gives_a_working_token(setup):
    member = setup["people"]["member"]
    verifier, challenge = _pkce()
    query = _allow(member, challenge)
    assert query["state"] == "txn-123"

    response = _exchange(query["code"], verifier)
    assert response.status_code == 200, response.content
    assert response["Cache-Control"] == "no-store"
    body = response.json()
    assert body["token_type"] == "Bearer"
    assert body["expires_in"] == 90 * 24 * 60 * 60

    token = APIToken.objects.get(token=body["access_token"])
    assert token.user_id == member.id
    assert token.workspace_id == setup["workspace"].id
    assert token.expired_at > timezone.now() + timedelta(days=89)

    api = APIClient()
    api.credentials(HTTP_X_API_KEY=body["access_token"])
    context = api.get("/api/v1/users/me/context/")
    assert context.status_code == 200
    assert context.json()["workspace"]["slug"] == setup["workspace"].slug

    # the code works once
    assert _exchange(query["code"], verifier).json()["error"] == "invalid_grant"


@pytest.mark.contract
@override_settings(**OAUTH_SETTINGS)
def test_client_secret_post_works_too(setup):
    verifier, challenge = _pkce()
    query = _allow(setup["people"]["member"], challenge)
    assert _exchange(query["code"], verifier, basic=False).status_code == 200


@pytest.mark.contract
@override_settings(**OAUTH_SETTINGS)
def test_wrong_verifier_secret_or_redirect_uri_get_nothing(setup):
    member = setup["people"]["member"]
    verifier, challenge = _pkce()
    query = _allow(member, challenge)
    assert _exchange(query["code"], verifier, secret="wrong").status_code == 401
    # a failed client check doesn't burn the code, but a wrong verifier does
    assert _exchange(query["code"], _pkce()[0]).json()["error"] == "invalid_grant"
    assert _exchange(query["code"], verifier).json()["error"] == "invalid_grant"

    verifier, challenge = _pkce()
    query = _allow(member, challenge)
    assert _exchange(query["code"], verifier, redirect_uri="https://evil.example/cb").json()["error"] == "invalid_grant"
    assert not APIToken.objects.filter(user=member, description__startswith="AI connection").exists()


@pytest.mark.contract
@override_settings(**OAUTH_SETTINGS)
def test_deny_sends_access_denied(setup):
    query = _allow(setup["people"]["member"], _pkce()[1], decision="deny")
    assert query == {"error": "access_denied", "error_description": "The person declined.", "state": "txn-123"}


@pytest.mark.contract
@override_settings(**OAUTH_SETTINGS)
def test_unregistered_client_or_redirect_uri_is_never_redirected_to(setup):
    browser = Client()
    browser.force_login(setup["people"]["member"])
    challenge = _pkce()[1]
    bad_uri = browser.get("/auth/o/authorize-app/", _authorize_params(challenge, redirect_uri="https://evil.example/cb"))
    assert bad_uri.status_code == 400
    bad_client = browser.get("/auth/o/authorize-app/", _authorize_params(challenge, client_id="someone-else"))
    assert bad_client.status_code == 400
    # PKCE is required; that error goes back to the (registered) client
    no_pkce = browser.get("/auth/o/authorize-app/", _authorize_params("", code_challenge_method=""))
    assert no_pkce.status_code == 302
    assert "error=invalid_request" in no_pkce["Location"]


@pytest.mark.contract
@override_settings(**OAUTH_SETTINGS)
def test_signed_out_people_sign_in_first_and_come_back(setup):
    response = Client().get("/auth/o/authorize-app/", _authorize_params(_pkce()[1]))
    assert response.status_code == 302
    location = urlsplit(response["Location"])
    next_path = parse_qs(location.query)["next_path"][0]
    assert next_path.startswith("/auth/o/authorize-app/?request=")

    # after signing in, the short link opens the Allow page
    browser = Client()
    browser.force_login(setup["people"]["member"])
    assert browser.get(next_path).status_code == 200


@pytest.mark.contract
def test_sign_in_with_workplace_is_off_without_its_settings(setup):
    assert Client().get("/auth/o/authorize-app/", _authorize_params(_pkce()[1])).status_code == 404
    assert Client().post("/auth/o/token/", {"grant_type": "authorization_code"}).status_code == 404


@pytest.mark.contract
@override_settings(**OAUTH_SETTINGS)
def test_connections_page_disconnects_ai_tokens_only(setup):
    member = setup["people"]["member"]
    verifier, challenge = _pkce()
    access_token = _exchange(_allow(member, challenge)["code"], verifier).json()["access_token"]
    personal = APIToken.objects.create(user=member, label="personal", token=f"tok-{uuid4().hex}")

    browser = Client()
    browser.force_login(member)
    page = browser.get("/auth/o/connections/")
    assert page.status_code == 200
    assert len(page.context["connections"]) == 1

    browser.post("/auth/o/connections/", {"connection": "all"})
    assert not APIToken.objects.get(token=access_token).is_active
    personal.refresh_from_db()
    assert personal.is_active

    api = APIClient()
    api.credentials(HTTP_X_API_KEY=access_token)
    assert api.get("/api/v1/users/me/context/").status_code in (401, 403)
