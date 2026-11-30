# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Welcome screen (plane/app/views/workspace/welcome_screen.py).

A workspace admin picks the animated welcome every member sees, or none (no welcome screen). The choice is saved on
the workspace: every member reads it, also from the workspace itself; only admins change it, and only through the
welcome-screen endpoint.

It plays once a day per person: the app claims the day when it opens, and only the first visit of the day (in the
person's own time zone) gets "show"; a reload, signing out and back in, or another device the same day doesn't.
"""

from datetime import date, datetime, timezone
from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.db.models import User, WelcomeScreenView, Workspace, WorkspaceMember

DESIGNS = ["sunrise", "aurora", "golden-lake", "city-morning"]


def _person(workspace, name, role):
    uid = uuid4().hex[:8]
    user = User.objects.create(email=f"{name}-{uid}@plane.so", username=f"{name}_{uid}", first_name=name)
    if role is not None:
        WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    return user


@pytest.fixture
def setup(db, workspace, create_user):
    people = {
        "admin": create_user,  # the workspace fixture makes its creator an admin
        "admin2": _person(workspace, "admin2", 20),
        "member": _person(workspace, "member", 15),
        "guest": _person(workspace, "guest", 5),
        "outsider": _person(workspace, "outsider", None),
    }
    clients = {}
    for name, user in people.items():
        client = APIClient()
        client.force_authenticate(user=user)
        clients[name] = client
    return {"workspace": workspace, "people": people, "clients": clients}


def _url(setup):
    return f"/api/workspaces/{setup['workspace'].slug}/welcome-screen/"


def _saved(setup):
    return Workspace.objects.get(pk=setup["workspace"].pk).welcome_screen_design


def _pick(setup, who, design):
    return setup["clients"][who].patch(_url(setup), {"design": design}, format="json")


@pytest.mark.contract
class TestReading:
    def test_no_design_until_an_admin_picks_one(self, setup):
        response = setup["clients"]["member"].get(_url(setup))
        assert response.status_code == 200, response.content
        body = response.json()
        assert body["design"] is None
        assert [d["key"] for d in body["designs"]] == DESIGNS
        assert _saved(setup) == ""

    @pytest.mark.parametrize("who", ["admin", "member", "guest"])
    def test_every_member_reads_the_choice(self, setup, who):
        Workspace.objects.filter(pk=setup["workspace"].pk).update(welcome_screen_design="aurora")
        response = setup["clients"][who].get(_url(setup))
        assert response.status_code == 200, response.content
        assert response.json()["design"] == "aurora"

    def test_people_outside_the_workspace_cannot_read_it(self, setup):
        assert setup["clients"]["outsider"].get(_url(setup)).status_code == 403

    def test_the_workspace_carries_the_choice_for_the_app(self, setup):
        Workspace.objects.filter(pk=setup["workspace"].pk).update(welcome_screen_design="city-morning")
        listed = setup["clients"]["member"].get("/api/users/me/workspaces/")
        assert listed.status_code == 200, listed.content
        mine = [w for w in listed.json() if w["slug"] == setup["workspace"].slug]
        assert mine and mine[0]["welcome_screen_design"] == "city-morning"
        detail = setup["clients"]["member"].get(f"/api/workspaces/{setup['workspace'].slug}/")
        assert detail.status_code == 200, detail.content
        assert detail.json()["welcome_screen_design"] == "city-morning"


@pytest.mark.contract
class TestChoosing:
    @pytest.mark.parametrize("design", DESIGNS)
    def test_an_admin_picks_any_design_and_it_is_saved(self, setup, design):
        response = _pick(setup, "admin", design)
        assert response.status_code == 200, response.content
        assert response.json()["design"] == design
        assert _saved(setup) == design
        # everyone now gets the same design
        for who in ("member", "guest", "admin2"):
            assert setup["clients"][who].get(_url(setup)).json()["design"] == design

    def test_another_admin_can_change_it(self, setup):
        _pick(setup, "admin", "aurora")
        response = _pick(setup, "admin2", "golden-lake")
        assert response.status_code == 200, response.content
        assert _saved(setup) == "golden-lake"

    @pytest.mark.parametrize("none", [None, ""])
    def test_choosing_none_turns_the_welcome_screen_off(self, setup, none):
        _pick(setup, "admin", "sunrise")
        response = _pick(setup, "admin", none)
        assert response.status_code == 200, response.content
        assert response.json()["design"] is None
        assert _saved(setup) == ""

    @pytest.mark.parametrize("who", ["member", "guest", "outsider"])
    def test_only_admins_choose(self, setup, who):
        _pick(setup, "admin", "aurora")
        response = _pick(setup, who, "city-morning")
        assert response.status_code == 403, response.content
        assert _saved(setup) == "aurora"

    @pytest.mark.parametrize("bad", ["rainbow", "Aurora", 3, ["aurora"], {"key": "aurora"}])
    def test_unknown_designs_are_refused(self, setup, bad):
        _pick(setup, "admin", "aurora")
        response = _pick(setup, "admin", bad)
        assert response.status_code == 400, response.content
        assert "design" in response.json()
        assert _saved(setup) == "aurora"

    def test_a_request_without_a_design_is_refused(self, setup):
        _pick(setup, "admin", "aurora")
        response = setup["clients"]["admin"].patch(_url(setup), {}, format="json")
        assert response.status_code == 400, response.content
        assert _saved(setup) == "aurora"

    def test_the_general_workspace_update_does_not_change_it(self, setup):
        _pick(setup, "admin", "aurora")
        response = setup["clients"]["admin"].patch(
            f"/api/workspaces/{setup['workspace'].slug}/", {"welcome_screen_design": "sunrise"}, format="json"
        )
        assert response.status_code == 200, response.content
        assert _saved(setup) == "aurora"


def _claim_url(setup):
    return f"/api/workspaces/{setup['workspace'].slug}/welcome-screen/claim/"


def _set_zone(setup, who, zone):
    # the test clients keep the user object they were given, so change that one (a real request reloads it)
    user = setup["people"][who]
    user.user_timezone = zone
    user.save(update_fields=["user_timezone"])


def _at(monkeypatch, moment):
    monkeypatch.setattr("plane.app.views.workspace.welcome_screen._now", lambda: moment)


def _claim(setup, who, client=None):
    response = (client or setup["clients"][who]).post(_claim_url(setup), {}, format="json")
    assert response.status_code == 200, response.content
    return response.json()


def _signed_in_again(setup, who):
    """A fresh sign-in (another browser, or after signing out): nothing kept on the client."""
    client = APIClient()
    client.force_authenticate(user=setup["people"][who])
    return client


def _due(setup, who="member", client=None):
    listed = (client or setup["clients"][who]).get("/api/users/me/workspaces/")
    assert listed.status_code == 200, listed.content
    mine = [w for w in listed.json() if w["slug"] == setup["workspace"].slug]
    assert mine, listed.content
    return mine[0]["welcome_screen_due"]


# 30 November 2026, 10:00 in India
MORNING = datetime(2026, 11, 30, 4, 30, tzinfo=timezone.utc)


@pytest.mark.contract
class TestOnceADay:
    @pytest.fixture(autouse=True)
    def _with_a_design(self, setup, monkeypatch):
        Workspace.objects.filter(pk=setup["workspace"].pk).update(welcome_screen_design="aurora")
        for who in setup["people"]:
            _set_zone(setup, who, "Asia/Kolkata")
        _at(monkeypatch, MORNING)

    def test_the_first_visit_of_the_day_plays_it(self, setup):
        assert _claim(setup, "member") == {"design": "aurora", "show": True}
        view = WelcomeScreenView.objects.get(workspace=setup["workspace"], member=setup["people"]["member"])
        assert view.last_seen_on == date(2026, 11, 30)

    def test_not_again_that_day_reload_sign_in_again_or_another_device(self, setup, monkeypatch):
        assert _claim(setup, "member")["show"] is True
        # a reload, an hour later
        _at(monkeypatch, datetime(2026, 11, 30, 5, 30, tzinfo=timezone.utc))
        assert _claim(setup, "member")["show"] is False
        # signed out and back in after lunch, or on another device
        _at(monkeypatch, datetime(2026, 11, 30, 9, 0, tzinfo=timezone.utc))
        assert _claim(setup, "member", _signed_in_again(setup, "member"))["show"] is False
        # still the same day just before midnight in India
        _at(monkeypatch, datetime(2026, 11, 30, 18, 29, tzinfo=timezone.utc))
        assert _claim(setup, "member", _signed_in_again(setup, "member"))["show"] is False

    def test_it_plays_again_the_next_day(self, setup, monkeypatch):
        assert _claim(setup, "member")["show"] is True
        # 1 December, 00:30 in India (still 30 November in UTC)
        _at(monkeypatch, datetime(2026, 11, 30, 19, 0, tzinfo=timezone.utc))
        assert _claim(setup, "member")["show"] is True
        assert _claim(setup, "member")["show"] is False
        _at(monkeypatch, datetime(2026, 12, 3, 3, 0, tzinfo=timezone.utc))
        assert _claim(setup, "member")["show"] is True
        # one row per person, moved each day
        assert WelcomeScreenView.objects.filter(member=setup["people"]["member"]).count() == 1

    def test_the_day_follows_the_persons_own_time_zone(self, setup, monkeypatch):
        _set_zone(setup, "member", "America/New_York")
        # 30 November, 10:00 in New York
        _at(monkeypatch, datetime(2026, 11, 30, 15, 0, tzinfo=timezone.utc))
        assert _claim(setup, "member")["show"] is True
        # 30 November, 22:00 in New York (already 1 December in UTC and India)
        _at(monkeypatch, datetime(2026, 12, 1, 3, 0, tzinfo=timezone.utc))
        assert _claim(setup, "member")["show"] is False

    def test_without_a_time_zone_the_companys_day_counts(self, setup, monkeypatch):
        _set_zone(setup, "member", "UTC")
        Workspace.objects.filter(pk=setup["workspace"].pk).update(timezone="UTC")
        # 30 November 23:00 UTC is already 1 December in India
        _at(monkeypatch, datetime(2026, 11, 30, 23, 0, tzinfo=timezone.utc))
        assert _claim(setup, "member")["show"] is True
        view = WelcomeScreenView.objects.get(member=setup["people"]["member"])
        assert view.last_seen_on == date(2026, 12, 1)

    def test_each_person_has_their_own_day(self, setup):
        assert _claim(setup, "member")["show"] is True
        for who in ("admin", "admin2", "guest"):
            assert _claim(setup, who)["show"] is True
        assert _claim(setup, "member")["show"] is False

    def test_with_no_design_nothing_plays_and_nothing_is_recorded(self, setup):
        Workspace.objects.filter(pk=setup["workspace"].pk).update(welcome_screen_design="")
        assert _claim(setup, "member") == {"design": None, "show": False}
        assert not WelcomeScreenView.objects.filter(member=setup["people"]["member"]).exists()
        # a design picked later that day still plays at their next visit
        _pick(setup, "admin", "city-morning")
        assert _claim(setup, "member") == {"design": "city-morning", "show": True}

    def test_turning_it_off_stops_it_even_on_a_new_day(self, setup, monkeypatch):
        assert _claim(setup, "member")["show"] is True
        _pick(setup, "admin", None)
        _at(monkeypatch, datetime(2026, 12, 1, 4, 30, tzinfo=timezone.utc))
        assert _claim(setup, "member") == {"design": None, "show": False}

    def test_the_workspace_list_says_whether_it_is_due_before_anything_shows(self, setup, monkeypatch):
        # the app loads the list before it shows anything, so the welcome can be there from the first frame
        assert _due(setup) is True
        # reading the list doesn't use it up
        assert _due(setup) is True
        assert _claim(setup, "member")["show"] is True
        assert _due(setup) is False
        assert _due(setup, "member", _signed_in_again(setup, "member")) is False
        # each person has their own day
        assert _due(setup, "guest") is True
        # and the next day it is due again
        _at(monkeypatch, datetime(2026, 12, 1, 4, 30, tzinfo=timezone.utc))
        assert _due(setup) is True

    def test_the_due_day_follows_the_persons_own_time_zone(self, setup, monkeypatch):
        _set_zone(setup, "member", "America/New_York")
        _at(monkeypatch, datetime(2026, 11, 30, 15, 0, tzinfo=timezone.utc))
        assert _claim(setup, "member")["show"] is True
        # 30 November, 22:00 in New York (already 1 December in UTC and India)
        _at(monkeypatch, datetime(2026, 12, 1, 3, 0, tzinfo=timezone.utc))
        assert _due(setup) is False

    def test_never_due_without_a_design(self, setup):
        Workspace.objects.filter(pk=setup["workspace"].pk).update(welcome_screen_design="")
        assert _due(setup) is False

    def test_people_outside_the_workspace_cannot_ask(self, setup):
        response = setup["clients"]["outsider"].post(_claim_url(setup), {}, format="json")
        assert response.status_code == 403, response.content
        assert not WelcomeScreenView.objects.filter(member=setup["people"]["outsider"]).exists()
