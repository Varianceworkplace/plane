# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Who may delete a time entry (plane.utils.rbac.AccessProfile.worklog_delete_people_ids).

The workspace is the plan's example (plane/tests/unit/utils/test_rbac_engine.py), role-based access on: PM A leads
Team A (A1 Junior, A2 Senior), PM B leads Team B (B1). One record behind a task's Worklogs and the Time Sheet, so the
same rule on both ways in:

  * HR: everyone's entries, also in projects HR isn't a member of (the Time Sheet deletes at workspace level);
  * Project Managers: their own and their team's, never another team's;
  * workspace admins: everyone's;
  * anyone else (Employees, seniors over juniors, people without a role): nobody's, not even their own;
  * editing keeps its rule (their own time, or an admin's); the role grid's Worklogs › Delete changes nothing.
"""

from datetime import datetime, timedelta, timezone

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import IssueActivity, IssueWorkLog, RolePermission, TeamMember
from plane.tests.unit.utils.test_rbac_engine import org  # noqa: F401  (the example workspace fixture)
from plane.utils.rbac import sync_project_access

DAY = datetime(2026, 11, 10, 9, 0, tzinfo=timezone.utc)


@pytest.fixture
def setup(org):  # noqa: F811
    org["workspace"].is_rbac_enabled = True
    org["workspace"].save(update_fields=["is_rbac_enabled"])
    sync_project_access(org["workspace"].id)
    team_a, _ = org["teams"]
    TeamMember.objects.filter(team=team_a, member=org["people"]["a2"]).update(level="senior")
    for project in org["projects"].values():
        project.is_time_tracking_enabled = True
        project.save(update_fields=["is_time_tracking_enabled"])
    clients = {}
    for name, user in org["people"].items():
        client = APIClient()
        client.force_authenticate(user=user)
        clients[name] = client
    entries = {}
    for who, issue in (
        ("a1", "shared_a1"),
        ("a2", "a_a2"),
        ("b1", "shared_b1"),
        ("pm_a", "a_a2"),
        # B1's time on a task of A1's: PM A sees the task, not B1's time
        ("b1_on_a1", "shared_a1"),
    ):
        issue = org["issues"][issue]
        entries[who] = IssueWorkLog.objects.create(
            workspace=org["workspace"],
            project=issue.project,
            issue=issue,
            logged_by=org["people"][who.split("_on_")[0]],
            duration=30,
            started_at=DAY,
            ended_at=DAY + timedelta(minutes=30),
            description=f"{who} work",
        )
    return {**org, "clients": clients, "entries": entries}


def _task_url(setup, entry):
    return (
        f"/api/workspaces/{setup['workspace'].slug}/projects/{entry.project_id}/issues/{entry.issue_id}"
        f"/worklogs/{entry.id}/"
    )


def _sheet_url(setup, entry):
    return f"/api/workspaces/{setup['workspace'].slug}/timesheet/{entry.id}/"


def _gone(entry):
    return IssueWorkLog.all_objects.get(pk=entry.pk).deleted_at is not None


@pytest.mark.contract
class TestWhoMayDelete:
    def test_hr_deletes_anyones_entry_from_the_time_sheet(self, setup):
        entry = setup["entries"]["b1"]
        response = setup["clients"]["hr"].delete(_sheet_url(setup, entry))
        assert response.status_code == status.HTTP_204_NO_CONTENT, response.content
        assert _gone(entry)
        history = IssueActivity.objects.get(issue_id=entry.issue_id, field="worklog")
        assert (history.verb, history.actor_id) == ("deleted", setup["people"]["hr"].id)

    def test_a_project_manager_deletes_their_own_and_their_teams_entries(self, setup):
        pm_a = setup["clients"]["pm_a"]
        assert pm_a.delete(_sheet_url(setup, setup["entries"]["pm_a"])).status_code == 204
        assert pm_a.delete(_sheet_url(setup, setup["entries"]["a2"])).status_code == 204
        # from the task too (PM A is in the Shared project)
        assert pm_a.delete(_task_url(setup, setup["entries"]["a1"])).status_code == 204
        assert all(_gone(setup["entries"][who]) for who in ("pm_a", "a2", "a1"))

    def test_but_not_another_teams(self, setup):
        entry = setup["entries"]["b1_on_a1"]
        # on a task PM A sees (A1's, in the Shared project): refused
        response = setup["clients"]["pm_a"].delete(_task_url(setup, entry))
        assert response.status_code == status.HTTP_403_FORBIDDEN
        assert "HR, Project Managers" in response.json()["error"]
        # not in PM A's Time Sheet at all
        assert setup["clients"]["pm_a"].delete(_sheet_url(setup, entry)).status_code == 404
        assert not _gone(entry)
        # PM B, who leads B1, may
        assert setup["clients"]["pm_b"].delete(_sheet_url(setup, entry)).status_code == 204

    def test_workspace_admins_delete_anyones_entry(self, setup):
        assert setup["clients"]["admin"].delete(_sheet_url(setup, setup["entries"]["a2"])).status_code == 204
        assert _gone(setup["entries"]["a2"])

    @pytest.mark.parametrize("who", ["a1", "loner"])
    def test_employees_and_people_without_a_role_cant_delete_even_their_own(self, setup, who):
        if who == "loner":
            entry = IssueWorkLog.objects.create(
                workspace=setup["workspace"],
                project=setup["projects"]["shared"],
                issue=setup["issues"]["shared_loner"],
                logged_by=setup["people"]["loner"],
                duration=30,
                started_at=DAY,
                ended_at=DAY + timedelta(minutes=30),
                description="loner work",
            )
        else:
            entry = setup["entries"]["a1"]
        client = setup["clients"][who]
        # without a role the task itself is out of reach (not found); A1 reaches it and is refused
        expected = status.HTTP_404_NOT_FOUND if who == "loner" else status.HTTP_403_FORBIDDEN
        assert client.delete(_task_url(setup, entry)).status_code == expected
        assert client.delete(_sheet_url(setup, entry)).status_code == status.HTTP_403_FORBIDDEN
        assert not _gone(entry)
        assert not IssueActivity.objects.filter(issue_id=entry.issue_id, field="worklog").exists()

    def test_a_senior_sees_a_juniors_time_but_cant_delete_it(self, setup):
        entry = setup["entries"]["a1"]
        client = setup["clients"]["a2"]
        assert client.get(_sheet_url(setup, entry)).status_code == 200
        assert client.delete(_sheet_url(setup, entry)).status_code == status.HTTP_403_FORBIDDEN
        assert not _gone(entry)

    def test_the_role_grid_doesnt_change_it(self, setup):
        # an Employee role granted Worklogs › Delete: All in the grid still can't delete
        RolePermission.objects.create(role=setup["roles"]["employee"], module="worklogs", action="delete", scope="all")
        entry = setup["entries"]["a1"]
        assert setup["clients"]["a1"].delete(_sheet_url(setup, entry)).status_code == status.HTTP_403_FORBIDDEN
        assert not _gone(entry)


@pytest.mark.contract
class TestTheScreensAreTold:
    def test_the_time_sheet_page(self, setup):
        entry = setup["entries"]["a1"]

        def flags(who):
            body = setup["clients"][who].get(_sheet_url(setup, entry)).json()
            return body["can_manage"], body["can_delete"]

        assert flags("a1") == (True, False)  # edits their own, can't delete it
        assert flags("pm_a")[1] is True
        assert flags("hr") == (False, True)
        assert flags("admin") == (True, True)

    def test_a_tasks_worklogs(self, setup):
        entry = setup["entries"]["a1"]
        url = f"/api/workspaces/{setup['workspace'].slug}/projects/{entry.project_id}/issues/{entry.issue_id}/worklogs/"

        def deletable(who):
            response = setup["clients"][who].get(url)
            assert response.status_code == 200, response.content
            return {row["id"]: row["can_delete"] for row in response.json()}

        theirs = str(setup["entries"]["b1_on_a1"].id)
        assert deletable("a1") == {str(entry.id): False, theirs: False}
        # PM A: their team member's yes, another team's no
        assert deletable("pm_a") == {str(entry.id): True, theirs: False}

    def test_editing_keeps_its_rule(self, setup):
        entry = setup["entries"]["a1"]
        response = setup["clients"]["a1"].patch(_task_url(setup, entry), {"description": "fixed note"}, format="json")
        assert response.status_code == status.HTTP_200_OK, response.content
        # someone else (not an admin) still can't: the task is out of their reach or the edit refused
        response = setup["clients"]["a2"].patch(_task_url(setup, entry), {"description": "x"}, format="json")
        assert response.status_code in (status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND)
        assert IssueWorkLog.objects.get(pk=entry.pk).description == "fixed note"
