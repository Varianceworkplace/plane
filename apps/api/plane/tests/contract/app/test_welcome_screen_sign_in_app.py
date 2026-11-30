# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The welcome screen straight after sign-in (plane.middleware.welcome_screen, welcome_screen_hint).

When the password is right and a welcome screen is due in the workspace the person lands in, the redirect into the
app carries a short-lived cookie naming the design, so the page can paint the welcome's first frame before the app
has loaded: no loading or dashboard screen in between. No design, already seen today, a wrong password, or someone
not onboarded yet: no cookie, and the app opens as usual. The hint only reads; playing the welcome records the day.
"""

import uuid

import pytest
from django.core.cache import cache
from django.test import Client
from django.utils import timezone

from plane.app.views.workspace.welcome_screen import _today
from plane.db.models import Profile, User, WelcomeScreenView, Workspace, WorkspaceMember
from plane.license.models import Instance, InstanceConfiguration
from plane.middleware.welcome_screen import WELCOME_SCREEN_COOKIE

UA = "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:15.0) Gecko/20100101 Firefox/15.0.1"
PASSWORD = "Right-Passw0rd!xyz"


@pytest.fixture(autouse=True)
def _clean():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def setup(db, monkeypatch):
    Instance.objects.update_or_create(
        id=Instance.objects.first().id if Instance.objects.exists() else uuid.uuid4(),
        defaults={
            "instance_name": "Test Instance",
            "instance_id": str(uuid.uuid4()),
            "current_version": "1.0.0",
            "domain": "http://localhost:8000",
            "last_checked_at": timezone.now(),
            "is_setup_done": True,
        },
    )
    settings_on = (("ENABLE_EMAIL_PASSWORD", "1"), ("ENABLE_MAGIC_LINK_LOGIN", "1"), ("EMAIL_HOST", "smtp.acme.test"))
    for key, value in settings_on:
        InstanceConfiguration.objects.update_or_create(key=key, defaults={"value": value, "category": "TEST"})
        monkeypatch.setenv(key, value)
    user = User.objects.create(email="priya@acme.test", username="priya", first_name="Priya", is_email_verified=True)
    user.set_password(PASSWORD)
    user.save()
    first = Workspace.objects.create(name="First", slug="first", owner=user, welcome_screen_design="aurora")
    home = Workspace.objects.create(name="VIPL", slug="vipl", owner=user, welcome_screen_design="sunrise")
    for workspace in (first, home):
        WorkspaceMember.objects.create(workspace=workspace, member=user, role=15)
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.is_onboarded = True
    profile.last_workspace_id = home.id
    profile.save()
    return {"user": user, "home": home, "first": first, "profile": profile}


def _sign_in(password=PASSWORD):
    response = Client(HTTP_USER_AGENT=UA).post(
        "/auth/sign-in/", {"email": "priya@acme.test", "password": password}, follow=False
    )
    assert response.status_code == 302, response.content
    return response


def _hint(response):
    cookie = response.cookies.get(WELCOME_SCREEN_COOKIE)
    return cookie.value if cookie else None


@pytest.mark.contract
class TestTheRedirectCarriesTheWelcome:
    def test_signing_in_names_the_design_of_the_workspace_they_land_in(self, setup):
        response = _sign_in()
        # into the app (its root, which opens their last workspace)
        assert response["Location"].startswith("http://localhost:3000")
        assert _hint(response) == "sunrise|vipl"
        cookie = response.cookies[WELCOME_SCREEN_COOKIE]
        # the page reads it before the app loads, then deletes it; it only lasts for the redirect
        assert not cookie["httponly"]
        assert cookie["path"] == "/"
        assert cookie["max-age"] == 60
        assert cookie["domain"] == ""

    def test_it_follows_where_they_land(self, setup):
        Profile.objects.filter(pk=setup["profile"].pk).update(last_workspace_id=setup["first"].id)
        assert _hint(_sign_in()) == "aurora|first"

    def test_the_hint_does_not_use_the_day_up(self, setup):
        _sign_in()
        assert not WelcomeScreenView.objects.filter(member=setup["user"]).exists()
        assert _hint(_sign_in()) == "sunrise|vipl"

    def test_nothing_when_no_design_is_picked(self, setup):
        Workspace.objects.filter(pk=setup["home"].pk).update(welcome_screen_design="")
        assert _hint(_sign_in()) is None

    def test_nothing_when_already_seen_today(self, setup):
        WelcomeScreenView.objects.create(
            workspace=setup["home"], member=setup["user"], last_seen_on=_today(setup["user"], setup["home"].timezone)
        )
        assert _hint(_sign_in()) is None

    def test_a_wrong_password_carries_nothing(self, setup):
        response = _sign_in(password="Wrong-Passw0rd!xyz")
        assert "error_code" in response["Location"]
        assert _hint(response) is None

    def test_nothing_before_onboarding(self, setup):
        Profile.objects.filter(pk=setup["profile"].pk).update(is_onboarded=False)
        assert _hint(_sign_in()) is None

    def test_ordinary_requests_carry_nothing(self, setup):
        client = Client(HTTP_USER_AGENT=UA)
        client.force_login(setup["user"])
        response = client.get("/api/users/me/")
        assert response.status_code == 200
        assert _hint(response) is None
