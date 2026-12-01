# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Stickies (plane/app/views/workspace/sticky.py).

Stickies are personal notes. A person can pin one so it stays at the top of their list, and filter the list by the
note's background colour. Nobody sees or changes another person's stickies.
"""

from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.db.models import Sticky, User, WorkspaceMember


@pytest.fixture
def setup(db, workspace, create_user):
    uid = uuid4().hex[:8]
    other = User.objects.create(email=f"other-{uid}@plane.so", username=f"other_{uid}", first_name="Other")
    WorkspaceMember.objects.create(workspace=workspace, member=other, role=15)
    me, them = APIClient(), APIClient()
    me.force_authenticate(user=create_user)
    them.force_authenticate(user=other)
    return {"workspace": workspace, "me": me, "them": them, "user": create_user, "other": other}


def _url(setup, sticky_id=None):
    base = f"/api/workspaces/{setup['workspace'].slug}/stickies/"
    return f"{base}{sticky_id}/" if sticky_id else base


def _make(setup, text, color="yellow", **extra):
    res = setup["me"].post(
        _url(setup), {"description_html": f"<p>{text}</p>", "background_color": color, **extra}, format="json"
    )
    assert res.status_code == 201, res.data
    return res.data


def _listed(setup, client="me", **params):
    res = setup[client].get(_url(setup), params)
    assert res.status_code == 200, res.data
    return [s["description_stripped"] for s in res.data["results"]]


@pytest.mark.contract
class TestStickyPin:
    def test_new_sticky_is_not_pinned(self, setup):
        assert _make(setup, "one")["is_pinned"] is False

    def test_newest_first_without_pins(self, setup):
        for text in ("one", "two", "three"):
            _make(setup, text)
        assert _listed(setup) == ["three", "two", "one"]

    def test_pinned_sticky_comes_first(self, setup):
        first = _make(setup, "one")
        _make(setup, "two")
        _make(setup, "three")
        res = setup["me"].patch(_url(setup, first["id"]), {"is_pinned": True}, format="json")
        assert res.status_code == 200, res.data
        assert res.data["is_pinned"] is True
        assert _listed(setup) == ["one", "three", "two"]

    def test_unpinning_puts_it_back_in_order(self, setup):
        first = _make(setup, "one", is_pinned=True)
        _make(setup, "two")
        assert _listed(setup) == ["one", "two"]
        setup["me"].patch(_url(setup, first["id"]), {"is_pinned": False}, format="json")
        assert _listed(setup) == ["two", "one"]

    def test_someone_else_cannot_pin_my_sticky(self, setup):
        mine = _make(setup, "mine")
        res = setup["them"].patch(_url(setup, mine["id"]), {"is_pinned": True}, format="json")
        assert res.status_code in (403, 404)
        assert Sticky.objects.get(pk=mine["id"]).is_pinned is False


@pytest.mark.contract
class TestStickyColourFilter:
    def test_filter_by_one_colour(self, setup):
        _make(setup, "a", "yellow")
        _make(setup, "b", "green")
        _make(setup, "c", "yellow")
        assert _listed(setup, background_color="yellow") == ["c", "a"]

    def test_filter_by_several_colours(self, setup):
        _make(setup, "a", "yellow")
        _make(setup, "b", "green")
        _make(setup, "c", "pink")
        assert _listed(setup, background_color="yellow,pink") == ["c", "a"]

    def test_no_filter_lists_everything(self, setup):
        _make(setup, "a", "yellow")
        _make(setup, "b", "green")
        assert _listed(setup, background_color="") == ["b", "a"]

    def test_filter_and_search_together(self, setup):
        _make(setup, "buy milk", "yellow")
        _make(setup, "call milkman", "green")
        _make(setup, "pay rent", "yellow")
        assert _listed(setup, background_color="yellow", query="milk") == ["buy milk"]

    def test_pinned_first_within_a_filter(self, setup):
        _make(setup, "a", "yellow", is_pinned=True)
        _make(setup, "b", "yellow")
        _make(setup, "c", "green", is_pinned=True)
        assert _listed(setup, background_color="yellow") == ["a", "b"]

    def test_only_my_stickies_are_listed(self, setup):
        _make(setup, "mine", "yellow")
        assert _listed(setup, client="them", background_color="yellow") == []
