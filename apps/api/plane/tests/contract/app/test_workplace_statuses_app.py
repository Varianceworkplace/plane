# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Workplace's task statuses in projects of project tasks (migration 0159, DEFAULT_STATES).

* an existing project: Todo becomes Open and Cancelled becomes Canceled (their tasks keep them), the other Workplace
  statuses are added in Workplace's order, Open is the default, an empty Backlog goes (a used one stays), and running
  it again changes nothing; helpdesk ticket projects are left alone;
* a new project starts with the 19 Workplace statuses, Open being the default.
"""

import importlib

import pytest
from django.apps import apps
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import Issue, Project, ProjectMember, State

migration = importlib.import_module("plane.db.migrations.0159_workplace_task_statuses")
WORKPLACE = [name for name, _group, _color in migration.STATUSES]


def _project(workspace, owner, identifier, **extra):
    project = Project.objects.create(
        name=f"Project {identifier}", identifier=identifier, workspace=workspace, created_by=owner, **extra
    )
    for name, group, default in [
        ("Backlog", "backlog", True),
        ("Todo", "unstarted", False),
        ("In Progress", "started", False),
        ("On Hold", "started", False),
        ("Completed", "completed", False),
        ("Cancelled", "cancelled", False),
    ]:
        State.objects.create(name=name, group=group, default=default, project=project, workspace=workspace)
    return project


def _names(project):
    return list(State.objects.filter(project=project).order_by("sequence").values_list("name", flat=True))


@pytest.mark.contract
def test_an_existing_project_gets_the_workplace_statuses(db, workspace, create_user):
    project = _project(workspace, create_user, "ALPHA")
    todo_task = Issue.objects.create(
        name="Old todo", project=project, workspace=workspace, state=State.objects.get(project=project, name="Todo")
    )
    tickets = _project(workspace, create_user, "TICKET", is_ticket_project=True)

    migration.add_statuses(apps, None)

    assert _names(project) == WORKPLACE
    todo_task.refresh_from_db()
    assert todo_task.state.name == "Open"
    assert State.objects.get(project=project, default=True).name == "Open"
    assert not State.objects.filter(project=project, name__in=["Backlog", "Todo", "Cancelled"]).exists()
    groups = dict(State.objects.filter(project=project).values_list("name", "group"))
    assert groups["Fixed"] == "completed" and groups["Reject"] == "cancelled" and groups["Reopen"] == "started"
    # tickets keep theirs
    assert set(_names(tickets)) == {"Backlog", "Todo", "In Progress", "On Hold", "Completed", "Cancelled"}

    # again: nothing changes
    migration.add_statuses(apps, None)
    assert _names(project) == WORKPLACE


@pytest.mark.contract
def test_a_used_backlog_stays(db, workspace, create_user):
    project = _project(workspace, create_user, "BETA")
    Issue.objects.create(
        name="In backlog",
        project=project,
        workspace=workspace,
        state=State.objects.get(project=project, name="Backlog"),
    )
    migration.add_statuses(apps, None)
    assert "Backlog" in _names(project)
    assert State.objects.get(project=project, default=True).name == "Open"


@pytest.mark.contract
def test_a_new_project_starts_with_the_workplace_statuses(db, workspace, create_user):
    client = APIClient()
    client.force_authenticate(user=create_user)
    response = client.post(
        f"/api/workspaces/{workspace.slug}/projects/",
        {"name": "Fresh", "identifier": "FRESH", "project_lead": str(create_user.id)},
        format="json",
    )
    assert response.status_code == status.HTTP_201_CREATED, response.content
    project = Project.objects.get(identifier="FRESH")
    assert _names(project) == WORKPLACE
    assert State.objects.get(project=project, default=True).name == "Open"
    assert ProjectMember.objects.filter(project=project, member=create_user).exists()
