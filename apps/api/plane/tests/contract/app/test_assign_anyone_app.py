# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Assigned to takes any active person in the workspace (plane.db.models.rbac.assignable_people).

* a project task can be assigned to an active workspace member who isn't in its project; they join the project as
  a Member on save (add_assignees_to_project), with role-based access on and off, on create and on edit, and can
  then open the task;
* suspended members and workspace guests still can't be assigned;
* a project lead from outside the project joins it when the project is updated.
"""

from uuid import uuid4

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import Issue, IssueAssignee, Project, ProjectMember, Role, State, User, UserRole, WorkspaceMember


def _user(workspace, first_name, role=15, is_active=True):
    uid = uuid4().hex[:8]
    user = User.objects.create(
        email=f"{first_name.lower()}-{uid}@plane.so",
        username=f"{first_name.lower()}_{uid}",
        first_name=first_name,
        display_name=first_name.lower(),
    )
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role, is_active=is_active)
    return user


def _client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


@pytest.fixture(params=[False, True], ids=["rbac-off", "rbac-on"])
def setup(request, db, workspace, create_user):
    if request.param:
        workspace.is_rbac_enabled = True
        workspace.save(update_fields=["is_rbac_enabled"])
    hiral = _user(workspace, "Hiral")
    manoj = _user(workspace, "Manoj")  # active, not in the project
    suspended = _user(workspace, "Gone", is_active=False)
    guest = _user(workspace, "Client", role=5)
    project = Project.objects.create(
        name="Google Form", identifier="GFORM", workspace=workspace, created_by=create_user
    )
    State.objects.create(name="Todo", project=project, workspace=workspace, group="unstarted", default=True)
    ProjectMember.objects.create(project=project, member=create_user, role=20, is_active=True)
    ProjectMember.objects.create(project=project, member=hiral, role=15, is_active=True)
    if request.param:
        # as in VIPL, everyone has a role: Employees see the tasks assigned to them
        employee = Role.objects.get(workspace=workspace, is_system=True, key="employee")
        for person in (hiral, manoj):
            UserRole.objects.create(workspace=workspace, role=employee, member=person)
    return {
        "workspace": workspace,
        "project": project,
        "admin": _client(create_user),
        "hiral": _client(hiral),
        "people": {"hiral": hiral, "manoj": manoj, "suspended": suspended, "guest": guest},
    }


def _issues_url(setup, issue_id=None):
    base = f"/api/workspaces/{setup['workspace'].slug}/projects/{setup['project'].id}/issues/"
    return f"{base}{issue_id}/" if issue_id else base


def _create(setup, *people):
    response = setup["admin"].post(
        _issues_url(setup), {"name": "Form fix", "assignee_ids": [str(p.id) for p in people]}, format="json"
    )
    assert response.status_code == status.HTTP_201_CREATED, response.content
    return response.json()["id"]


def _assignees(issue_id):
    return set(IssueAssignee.objects.filter(issue_id=issue_id).values_list("assignee_id", flat=True))


def _is_member(setup, person):
    return ProjectMember.objects.filter(project=setup["project"], member=person, is_active=True, role__gte=15).exists()


@pytest.mark.contract
def test_someone_outside_the_project_can_be_assigned_and_joins_it(setup):
    manoj = setup["people"]["manoj"]
    assert not _is_member(setup, manoj)
    issue_id = _create(setup, manoj)
    assert _assignees(issue_id) == {manoj.id}
    assert _is_member(setup, manoj)
    # and can open the task
    response = _client(manoj).get(_issues_url(setup, issue_id))
    assert response.status_code == status.HTTP_200_OK, response.content


@pytest.mark.contract
def test_assigning_on_edit_also_adds_them(setup):
    hiral, manoj = setup["people"]["hiral"], setup["people"]["manoj"]
    issue_id = _create(setup, hiral)
    # Hiral, its assignee, hands it to Manoj (a task assigned to someone is private to them)
    response = setup["hiral"].patch(_issues_url(setup, issue_id), {"assignee_ids": [str(manoj.id)]}, format="json")
    assert response.status_code in (status.HTTP_200_OK, status.HTTP_204_NO_CONTENT), response.content
    assert _assignees(issue_id) == {manoj.id}
    assert _is_member(setup, manoj)


@pytest.mark.contract
def test_suspended_people_and_guests_are_not_assigned(setup):
    people = setup["people"]
    issue_id = _create(setup, people["hiral"], people["suspended"], people["guest"])
    assert _assignees(issue_id) == {people["hiral"].id}
    assert not _is_member(setup, people["suspended"])
    assert not _is_member(setup, people["guest"])


@pytest.mark.contract
def test_a_lead_from_outside_the_project_joins_it(setup):
    manoj = setup["people"]["manoj"]
    response = setup["admin"].patch(
        f"/api/workspaces/{setup['workspace'].slug}/projects/{setup['project'].id}/",
        {"project_lead": str(manoj.id)},
        format="json",
    )
    assert response.status_code == status.HTTP_200_OK, response.content
    assert ProjectMember.objects.filter(project=setup["project"], member=manoj, is_active=True).exists()
    assert Issue.objects.filter(project=setup["project"]).count() == 0
