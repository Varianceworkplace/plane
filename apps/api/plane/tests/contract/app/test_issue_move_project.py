# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for moving a project task to another project (plane.app.views.issue.move).

Rules under test:
  * the task and its sub-tasks go to the new project, each with its next task number
  * status: same name, else the same kind; labels of the same name stay, others come off
  * cycle / module / milestone links come off; time entries, comments and the rest go with the task
  * History notes the move
  * the person must be able to add project tasks in the new project; guests can't move; tickets can't move
"""

from uuid import uuid4

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import (
    Cycle,
    CycleIssue,
    Issue,
    IssueActivity,
    IssueAssignee,
    IssueComment,
    IssueLabel,
    IssueSequence,
    IssueWorkLog,
    Label,
    Project,
    ProjectMember,
    State,
    User,
    WorkspaceMember,
)


def _user(workspace, first_name, role=15):
    uid = uuid4().hex[:8]
    user = User.objects.create(
        email=f"{first_name.lower()}-{uid}@plane.so",
        username=f"{first_name.lower()}_{uid}",
        first_name=first_name,
        last_name="Test",
        display_name=first_name.lower(),
    )
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    return user


def _client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _project(workspace, owner, name, identifier, **extra):
    project = Project.objects.create(name=name, identifier=identifier, workspace=workspace, created_by=owner, **extra)
    states = {
        "todo": State.objects.create(name="Todo", project=project, workspace=workspace, group="backlog", default=True),
        "doing": State.objects.create(name="In Progress", project=project, workspace=workspace, group="started"),
    }
    return project, states


def _url(slug, project_id, issue_id):
    return f"/api/workspaces/{slug}/projects/{project_id}/issues/{issue_id}/move-project/"


@pytest.fixture
def setup(db, workspace, create_user):
    member = _user(workspace, "Hiral")
    outsider = _user(workspace, "Vijay")
    guest = _user(workspace, "Guest", role=5)
    source, source_states = _project(workspace, create_user, "Alpha", "ALPHA")
    target, target_states = _project(workspace, create_user, "Beta", "BETA")
    # Beta's own "Working" status is the started one
    State.objects.filter(pk=target_states["doing"].pk).update(name="Working")
    for project in (source, target):
        ProjectMember.objects.create(project=project, member=member, role=15, workspace=workspace)
    ProjectMember.objects.create(project=source, member=outsider, role=15, workspace=workspace)
    ProjectMember.objects.create(project=source, member=guest, role=5, workspace=workspace)
    # Beta already has a task: the moved ones are numbered after it
    Issue.objects.create(name="Beta's first", workspace=workspace, project=target, state=target_states["todo"])
    task = Issue.objects.create(
        name="Move me", workspace=workspace, project=source, state=source_states["doing"], created_by=member
    )
    subtask = Issue.objects.create(
        name="Sub-task", workspace=workspace, project=source, state=source_states["todo"], parent=task
    )
    # work items are private to their assignees (plane.utils.work_item_visibility): let everyone in
    for issue in (task, subtask):
        for person in (member, outsider, guest):
            IssueAssignee.objects.create(issue=issue, assignee=person, project=source, workspace=workspace)
    return {
        "workspace": workspace,
        "member": member,
        "outsider": outsider,
        "guest": guest,
        "source": source,
        "target": target,
        "target_states": target_states,
        "task": task,
        "subtask": subtask,
    }


@pytest.mark.contract
class TestMoveProjectTask:
    def test_the_task_and_its_subtasks_move_with_what_belongs_to_them(self, setup):
        s = setup
        workspace, source, target, task, subtask = s["workspace"], s["source"], s["target"], s["task"], s["subtask"]
        shared = Label.objects.create(name="API", project=source, workspace=workspace)
        Label.objects.create(name="api", project=target, workspace=workspace)
        only_here = Label.objects.create(name="Design", project=source, workspace=workspace)
        IssueLabel.objects.create(issue=task, label=shared, project=source, workspace=workspace)
        IssueLabel.objects.create(issue=task, label=only_here, project=source, workspace=workspace)
        cycle = Cycle.objects.create(name="Sprint", project=source, workspace=workspace, owned_by=s["member"])
        CycleIssue.objects.create(issue=task, cycle=cycle, project=source, workspace=workspace)
        IssueWorkLog.objects.create(
            issue=task, project=source, workspace=workspace, logged_by=s["member"], duration=30, description="Work"
        )
        IssueComment.objects.create(
            issue=task, project=source, workspace=workspace, comment_html="<p>hi</p>", actor=s["member"]
        )

        response = _client(s["member"]).post(
            _url(workspace.slug, source.id, task.id), {"project_id": str(target.id)}, format="json"
        )

        assert response.status_code == status.HTTP_200_OK, response.data
        task.refresh_from_db()
        subtask.refresh_from_db()
        assert task.project_id == subtask.project_id == target.id
        # numbered after Beta's first task, the task before its sub-task
        assert (task.sequence_id, subtask.sequence_id) == (2, 3)
        assert response.data["identifier"] == "BETA-2"
        assert IssueSequence.objects.get(issue=task).project_id == target.id
        # "In Progress" has no namesake in Beta: its started status; "Todo" keeps its name
        assert task.state_id == s["target_states"]["doing"].id
        assert subtask.state.name == "Todo" and subtask.state.project_id == target.id
        assert subtask.parent_id == task.id
        labels = IssueLabel.objects.filter(issue=task, deleted_at__isnull=True)
        assert [label.label.name for label in labels] == ["api"]
        assert not CycleIssue.objects.filter(issue=task, deleted_at__isnull=True).exists()
        assert IssueWorkLog.objects.get(issue=task).project_id == target.id
        assert IssueComment.objects.get(issue=task).project_id == target.id
        activity = IssueActivity.objects.get(issue=task, field="project")
        assert activity.old_value == "Alpha (ALPHA-1)" and activity.new_value == "Beta (BETA-2)"

    def test_someone_who_cant_add_tasks_in_the_other_project_cant_move_there(self, setup):
        s = setup
        response = _client(s["outsider"]).post(
            _url(s["workspace"].slug, s["source"].id, s["task"].id), {"project_id": str(s["target"].id)}, format="json"
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN
        s["task"].refresh_from_db()
        assert s["task"].project_id == s["source"].id

    def test_guests_cant_move(self, setup):
        s = setup
        response = _client(s["guest"]).post(
            _url(s["workspace"].slug, s["source"].id, s["task"].id), {"project_id": str(s["target"].id)}, format="json"
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_the_same_project_or_a_ticket_project_is_refused(self, setup):
        s = setup
        client = _client(s["member"])
        url = _url(s["workspace"].slug, s["source"].id, s["task"].id)
        assert client.post(url, {"project_id": str(s["source"].id)}, format="json").status_code == 400
        tickets, _ = _project(s["workspace"], s["member"], "Tickets", "TKT", is_ticket_project=True)
        ProjectMember.objects.create(project=tickets, member=s["member"], role=15, workspace=s["workspace"])
        assert client.post(url, {"project_id": str(tickets.id)}, format="json").status_code == 403
        s["task"].refresh_from_db()
        assert s["task"].project_id == s["source"].id
