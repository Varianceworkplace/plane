# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The top search box finds projects (plane.app.views.search.base.GlobalSearchEndpoint.filter_projects): every word
typed must be in the project's name or code, in any order; only projects the person is a member of."""

import pytest
from rest_framework.test import APIClient

from plane.db.models import Project, ProjectMember
from plane.tests.unit.utils.test_rbac_engine import org  # noqa: F401  (the example workspace fixture)


@pytest.fixture
def setup(org):  # noqa: F811
    w = org["workspace"]
    project = Project.objects.create(name="Greenleaf Clinic – CRM Integration", identifier="GLCRM", workspace=w)
    ProjectMember.objects.create(workspace=w, project=project, member=org["people"]["a1"], role=15)
    client = APIClient()
    client.force_authenticate(user=org["people"]["a1"])
    return {**org, "client": client}


def _projects(setup, term, **params):
    response = setup["client"].get(
        f"/api/workspaces/{setup['workspace'].slug}/search/",
        {"search": term, "workspace_search": "true", "entities": "project", **params},
    )
    assert response.status_code == 200, response.content
    return [project["name"] for project in response.json()["results"]["project"]]


@pytest.mark.contract
class TestProjectSearch:
    def test_words_in_any_order(self, setup):
        assert _projects(setup, "greenleaf crm") == ["Greenleaf Clinic – CRM Integration"]
        assert _projects(setup, "CRM   greenleaf") == ["Greenleaf Clinic – CRM Integration"]
        assert _projects(setup, "greenleaf mobile") == []

    def test_by_code(self, setup):
        assert _projects(setup, "glcrm") == ["Greenleaf Clinic – CRM Integration"]

    def test_from_inside_another_project(self, setup):
        shared = setup["projects"]["shared"]
        assert _projects(setup, "greenleaf", project_id=str(shared.id)) == ["Greenleaf Clinic – CRM Integration"]

    def test_only_their_projects(self, setup):
        # A1 isn't a member of Open; A2 isn't a member of Greenleaf
        assert _projects(setup, "open") == []
        other = APIClient()
        other.force_authenticate(user=setup["people"]["a2"])
        response = other.get(
            f"/api/workspaces/{setup['workspace'].slug}/search/",
            {"search": "greenleaf", "workspace_search": "true", "entities": "project"},
        )
        assert response.json()["results"]["project"] == []


def _search(client, slug, term, entity):
    response = client.get(
        f"/api/workspaces/{slug}/search/", {"search": term, "workspace_search": "true", "entities": entity}
    )
    assert response.status_code == 200, response.content
    return response.json()["results"][entity]


@pytest.mark.contract
class TestEveryModule:
    """The top search box finds records of every module (user's request, 4 Dec 2026), each only as far as its own
    page shows it to the person."""

    def test_project_task_by_number_exactly(self, setup):
        issue = setup["issues"]["shared_a1"]
        found = _search(setup["client"], setup["workspace"].slug, f"shared-{issue.sequence_id}", "issue")
        assert [row["id"] for row in found] == [str(issue.id)]
        # words of the name, in any order
        found = _search(setup["client"], setup["workspace"].slug, "a1 shared", "issue")
        assert str(issue.id) in [row["id"] for row in found]

    def test_milestones(self, setup):
        from plane.db.models import Milestone

        project = setup["projects"]["shared"]
        project.is_milestone_enabled = True
        project.save(update_fields=["is_milestone_enabled"])
        milestone = Milestone.objects.create(workspace=setup["workspace"], project=project, title="Release 2 Beta")
        found = _search(setup["client"], setup["workspace"].slug, "beta release", "milestone")
        assert [row["id"] for row in found] == [str(milestone.id)]
        # A2 isn't in the Shared project
        other = APIClient()
        other.force_authenticate(user=setup["people"]["a2"])
        assert _search(other, setup["workspace"].slug, "beta release", "milestone") == []

    def test_time_entries_by_number_and_note(self, setup):
        from plane.db.models import IssueWorkLog
        from plane.db.models.worklog import TimesheetNumberCounter

        # numbers as in real use (TIME-BILLING-337848)
        TimesheetNumberCounter.objects.update_or_create(pk=1, defaults={"last_number": 337000})
        issue = setup["issues"]["shared_a1"]
        project = issue.project
        entry = IssueWorkLog.objects.create(
            workspace=setup["workspace"],
            project=project,
            issue=issue,
            logged_by=setup["people"]["a1"],
            duration=30,
            description="Fixed the discount filter",
        )
        slug = setup["workspace"].slug
        number = entry.timesheet_no.removeprefix("TIME-BILLING-")
        assert [row["id"] for row in _search(setup["client"], slug, number, "timesheet")] == [str(entry.id)]
        assert [row["id"] for row in _search(setup["client"], slug, "discount fixed", "timesheet")] == [str(entry.id)]
        # someone who may not see A1's time doesn't find it
        other = APIClient()
        other.force_authenticate(user=setup["people"]["b1"])
        assert _search(other, slug, "discount fixed", "timesheet") == []

    def test_people_and_holidays(self, setup):
        from datetime import date

        from plane.db.models import Holiday

        Holiday.objects.create(workspace=setup["workspace"], date=date(2026, 11, 8), name="Diwali")
        slug = setup["workspace"].slug
        a2 = setup["people"]["a2"]
        names = [row["id"] for row in _search(setup["client"], slug, a2.first_name, "member")]
        assert str(a2.id) in names
        assert [row["name"] for row in _search(setup["client"], slug, "diwali", "holiday")] == ["Diwali"]
