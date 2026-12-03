# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Projects › Project Tasks: the quick tabs over the list (task_tab) and their counts (issues/tab-counts/).

* To do = Backlog and Todo; In progress = started but not On Hold; On hold; Completed; Overdue = due before today and
  not completed or cancelled; "all", nothing or an unknown tab shows every task;
* the counts follow the list's other filters (search, assignees) and never count a task the person may not see.
"""

from datetime import date, timedelta
from uuid import uuid4

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import Issue, Project, ProjectMember, State, User, WorkspaceMember


def _user(workspace, first_name, role=15):
    uid = uuid4().hex[:8]
    user = User.objects.create(
        email=f"{first_name.lower()}-{uid}@plane.so",
        username=f"{first_name.lower()}_{uid}",
        first_name=first_name,
        display_name=first_name.lower(),
    )
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    return user


def _client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture
def setup(db, workspace, create_user):
    hiral, vijay = _user(workspace, "Hiral"), _user(workspace, "Vijay")
    project = Project.objects.create(
        name="Acme Retail", identifier="ACMEWEB", workspace=workspace, created_by=create_user
    )
    states = {
        name: State.objects.create(
            name=name, project=project, workspace=workspace, group=group, default=(name == "Todo")
        )
        for name, group in [
            ("Backlog", "backlog"),
            ("Todo", "unstarted"),
            ("In Progress", "started"),
            ("On Hold", "started"),
            ("Completed", "completed"),
            ("Cancelled", "cancelled"),
        ]
    }
    for member in (create_user, hiral, vijay):
        ProjectMember.objects.create(project=project, member=member, role=15, is_active=True)
    clients = {"hiral": _client(hiral), "vijay": _client(vijay)}
    yesterday = (date.today() - timedelta(days=2)).isoformat()
    tomorrow = (date.today() + timedelta(days=2)).isoformat()

    def create(name, state, due=None, assignee=hiral):
        payload = {"name": name, "assignee_ids": [str(assignee.id)], "target_date": due}
        response = clients["hiral"].post(
            f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/", payload, format="json"
        )
        assert response.status_code == status.HTTP_201_CREATED, response.content
        Issue.objects.filter(pk=response.json()["id"]).update(state=states[state])

    create("Backlog idea", "Backlog")
    create("Write test cases", "Todo", due=yesterday)  # overdue
    create("Build header", "In Progress", due=tomorrow)
    create("Client call", "On Hold", due=yesterday)  # overdue
    create("Login page", "Completed", due=yesterday)  # done, so not overdue
    create("Dropped idea", "Cancelled", due=yesterday)  # cancelled, so not overdue
    create("Vijay's payroll", "Todo", due=yesterday, assignee=vijay)  # Hiral may not see it
    return {"workspace": workspace, "clients": clients}


def _names(setup, tab, **params):
    response = setup["clients"]["hiral"].get(
        f"/api/workspaces/{setup['workspace'].slug}/issues/",
        {"task_tab": tab, "per_page": 50, "cursor": "50:0:0", **params},
    )
    assert response.status_code == status.HTTP_200_OK, response.content
    rows = response.json()["results"]
    if isinstance(rows, dict):  # grouped results
        rows = [issue for group in rows.values() for issue in group.get("results", [])]
    return {issue["name"] for issue in rows}


def _counts(setup, who="hiral", **params):
    response = setup["clients"][who].get(f"/api/workspaces/{setup['workspace'].slug}/issues/tab-counts/", params)
    assert response.status_code == status.HTTP_200_OK, response.content
    return response.json()


@pytest.mark.contract
def test_each_tab_lists_its_tasks(setup):
    everything = {"Backlog idea", "Write test cases", "Build header", "Client call", "Login page", "Dropped idea"}
    assert _names(setup, "all") == everything
    assert _names(setup, "") == everything
    assert _names(setup, "nonsense") == everything
    assert _names(setup, "todo") == {"Backlog idea", "Write test cases"}
    assert _names(setup, "in_progress") == {"Build header"}
    assert _names(setup, "on_hold") == {"Client call"}
    assert _names(setup, "completed") == {"Login page"}
    assert _names(setup, "overdue") == {"Write test cases", "Client call"}


@pytest.mark.contract
def test_counts_match_the_tabs_and_skip_hidden_tasks(setup):
    assert _counts(setup) == {
        "all": 6,
        "todo": 2,
        "in_progress": 1,
        "on_hold": 1,
        "completed": 1,
        "overdue": 2,
    }


@pytest.mark.contract
def test_counts_follow_the_other_filters(setup):
    counts = _counts(setup, search="idea")
    assert counts["all"] == 2 and counts["todo"] == 1 and counts["overdue"] == 0
    # the tab itself doesn't narrow its own counts
    assert _counts(setup, task_tab="completed")["all"] == 6
