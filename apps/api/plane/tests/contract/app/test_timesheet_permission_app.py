# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The role editor's Timesheet row (user's request, 2 Dec 2026): Timesheet › View decides whose entries the Time
Sheet lists and exports, apart from Worklogs and reports › View.

The workspace is the plan's example (plane/tests/unit/utils/test_rbac_engine.py), role-based access on: PM A leads
Team A (A1, A2), PM B leads Team B (B1).

  * the built-in roles start where the Time Sheet was: HR everyone's, Project Managers their team's, Employees
    their own;
  * changing Timesheet › View changes the Time Sheet only (a task's worklogs keep Worklogs › View); a team's leads
    still see their team's time, whatever the scope (as with Worklogs);
  * Not allowed: only their own time (everyone always sees their own, as with Worklogs);
  * the row takes only View: a role can't be given Timesheet › Create / Edit / Delete.
"""

from datetime import datetime, timedelta, timezone

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import IssueWorkLog, RolePermission
from plane.tests.unit.utils.test_rbac_engine import org  # noqa: F401  (the example workspace fixture)
from plane.utils.rbac import sync_project_access

DAY = datetime(2026, 11, 10, 9, 0, tzinfo=timezone.utc)


@pytest.fixture
def setup(org):  # noqa: F811
    org["workspace"].is_rbac_enabled = True
    org["workspace"].save(update_fields=["is_rbac_enabled"])
    sync_project_access(org["workspace"].id)
    clients = {}
    for name, user in org["people"].items():
        client = APIClient()
        client.force_authenticate(user=user)
        clients[name] = client
    entries = {}
    for who, issue in (("a1", "shared_a1"), ("a2", "a_a2"), ("b1", "shared_b1"), ("pm_a", "a_a2")):
        issue = org["issues"][issue]
        entries[who] = IssueWorkLog.objects.create(
            workspace=org["workspace"],
            project=issue.project,
            issue=issue,
            logged_by=org["people"][who],
            duration=30,
            started_at=DAY,
            ended_at=DAY + timedelta(minutes=30),
            description=f"{who} work",
        )
    base = f"/api/workspaces/{org['workspace'].slug}/"
    return {**org, "clients": clients, "entries": entries, "base": base}


def _sheet(setup, who):
    """Whose entries the person's Time Sheet lists (everyone they may see)."""
    response = setup["clients"][who].get(setup["base"] + "timesheet/?person=all&per_page=100")
    if response.status_code != status.HTTP_200_OK:
        return response.status_code
    people = setup["people"]
    names = {str(user.id): name for name, user in people.items()}
    return {names[row["logged_by"]["id"]] for row in response.json()["results"] if row["logged_by"]["id"] in names}


def _timesheet_view(setup, role_key, scope):
    role = setup["roles"][role_key]
    RolePermission.objects.filter(role=role, module="timesheet", action="view").delete()
    if scope:
        RolePermission.objects.create(role=role, module="timesheet", action="view", scope=scope)


@pytest.mark.contract
class TestTimesheetPermission:
    def test_the_built_in_roles_start_where_the_time_sheet_was(self, setup):
        assert _sheet(setup, "hr") >= {"a1", "a2", "b1", "pm_a"}
        assert _sheet(setup, "pm_a") == {"a1", "a2", "pm_a"}
        assert _sheet(setup, "a1") == {"a1"}

    def test_timesheet_view_changes_the_time_sheet_not_the_worklogs(self, setup):
        # HR leads no team: Own is just their own time (a team's leads always see their team's, whatever the scope)
        _timesheet_view(setup, "hr", "own")
        assert _sheet(setup, "hr") == set()
        # a task's Worklogs still follow Worklogs › View (All for HR): A2's time on A2's task stays visible
        entry = setup["entries"]["a2"]
        url = f"{setup['base']}projects/{entry.project_id}/issues/{entry.issue_id}/worklogs/"
        listed = setup["clients"]["hr"].get(url)
        assert listed.status_code == status.HTTP_200_OK
        assert str(entry.id) in {row["id"] for row in listed.json()}

    def test_widening_it_shows_more_on_the_time_sheet(self, setup):
        _timesheet_view(setup, "employee", "all")
        assert _sheet(setup, "a1") >= {"a1", "a2", "b1", "pm_a"}

    def test_not_allowed_leaves_only_their_own_time(self, setup):
        # as with Worklogs: everyone always sees their own time (people without a role too)
        _timesheet_view(setup, "employee", None)
        assert _sheet(setup, "a1") == {"a1"}
        own = setup["entries"]["a1"]
        assert setup["clients"]["a1"].get(f"{setup['base']}timesheet/{own.id}/").status_code == status.HTTP_200_OK

    def test_the_row_takes_only_view(self, setup):
        hr, url = setup["clients"]["hr"], setup["base"] + "access-control/roles/"
        bad = {"name": "Clerk", "permissions": [{"module": "timesheet", "action": "edit", "scope": "all"}]}
        assert hr.post(url, bad, format="json").status_code == status.HTTP_400_BAD_REQUEST
        good = {"name": "Clerk", "permissions": [{"module": "timesheet", "action": "view", "scope": "all"}]}
        assert hr.post(url, good, format="json").status_code == status.HTTP_201_CREATED
        overview = hr.get(setup["base"] + "access-control/").json()
        timesheet = next(module for module in overview["modules"] if module["key"] == "timesheet")
        assert timesheet == {"key": "timesheet", "label": "Timesheet", "actions": ["view"]}
