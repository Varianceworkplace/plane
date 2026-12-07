# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Project Tasks › Assigned to offers only the people whose tasks the person can see (user's request, 7 Dec 2026).

A Junior (Employee, View: Own) sees only themselves, so the filter is hidden; once they give a task they created to
someone, that person is offered too. A PM gets their team's people; admins anyone (None)."""

import pytest
from rest_framework.test import APIClient

from plane.tests.unit.utils.test_rbac_engine import _issue, org  # noqa: F401  (the example workspace fixture)
from plane.utils.rbac import sync_project_access


@pytest.fixture
def setup(org):  # noqa: F811
    org["workspace"].is_rbac_enabled = True
    org["workspace"].save(update_fields=["is_rbac_enabled"])
    sync_project_access(org["workspace"].id)
    return org


def _people(setup, who):
    client = APIClient()
    client.force_authenticate(user=setup["people"][who])
    response = client.get(f"/api/workspaces/{setup['workspace'].slug}/access-control/me/task-people/")
    assert response.status_code == 200, response.content
    return response.json()["people"]


def _id(setup, who):
    return str(setup["people"][who].id)


@pytest.mark.contract
class TestTaskFilterPeople:
    def test_a_junior_sees_only_themselves(self, setup):
        assert _people(setup, "b1") == [_id(setup, "b1")]

    def test_a_task_they_gave_to_someone_offers_that_person(self, setup):
        _issue(setup["projects"]["shared"], "A1 asks B1", assignee=setup["people"]["b1"], creator=setup["people"]["a1"])
        assert sorted(_people(setup, "a1")) == sorted([_id(setup, "a1"), _id(setup, "b1")])
        # B1's other work stays out of A1's reach; only the person is offered
        assert _id(setup, "a2") not in _people(setup, "a1")

    def test_a_pm_gets_their_team(self, setup):
        people = _people(setup, "pm_a")
        assert {_id(setup, "a1"), _id(setup, "a2"), _id(setup, "pm_a")} <= set(people)

    def test_admins_get_everyone(self, setup):
        assert _people(setup, "admin") is None
