# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for "Create code review task" (plane.utils.code_review_task).

Rules under test:
  * saving a project task's details with "Create code review task" Yes makes one more project task, "Code Review -
    <name>", of type Code Review, Open, same priority / technology / project / assignee, dated today, Git URL "NA",
    linked to the task with a "relates to" relation (not a sub-task);
  * No or empty makes none; turning it Yes on a later edit makes one; saving again never makes a second one;
  * the review task doesn't make one of its own;
  * the assignee and the creator see the review task as they see the task.
"""

from datetime import date
from uuid import uuid4

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import (
    Issue,
    IssueAssignee,
    IssueRelation,
    IssueTaskDetail,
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
    hiral = _user(workspace, "Hiral")
    vijay = _user(workspace, "Vijay")
    project = Project.objects.create(
        name="Verbix", identifier="VERBIX", workspace=workspace, created_by=create_user, is_task_details_enabled=True
    )
    # the default state isn't Open: the review task still starts Open
    State.objects.create(name="Backlog", project=project, workspace=workspace, group="backlog", default=True)
    open_state = State.objects.create(name="Open", project=project, workspace=workspace, group="unstarted")
    ProjectMember.objects.create(project=project, member=create_user, role=20, is_active=True)
    ProjectMember.objects.create(project=project, member=hiral, role=15, is_active=True)
    ProjectMember.objects.create(project=project, member=vijay, role=15, is_active=True)
    return {
        "workspace": workspace,
        "project": project,
        "open": open_state,
        "people": {"admin": create_user, "hiral": hiral, "vijay": vijay},
        "hiral": _client(hiral),
        "vijay": _client(vijay),
    }


def _issues_url(setup, issue_id=None):
    base = f"/api/workspaces/{setup['workspace'].slug}/projects/{setup['project'].id}/issues/"
    return f"{base}{issue_id}/" if issue_id else base


def _detail_url(setup, issue_id):
    return f"{_issues_url(setup, issue_id)}task-detail/"


def _create(setup, client, assignee, name="Buy number", priority="medium"):
    response = client.post(
        _issues_url(setup),
        {"name": name, "priority": priority, "assignee_ids": [str(assignee.id)]},
        format="json",
    )
    assert response.status_code == status.HTTP_201_CREATED, response.content
    return response.json()["id"]


def _save(setup, client, issue_id, **fields):
    response = client.patch(_detail_url(setup, issue_id), fields, format="json")
    assert response.status_code == status.HTTP_200_OK, response.content
    return response.json()


def _reviews():
    return Issue.all_objects.filter(name__startswith="Code Review - ")


DETAILS = {"task_type": "Development", "technology": "ReactJs", "git_url": "https://git.example.com/mr/1"}


@pytest.mark.contract
def test_yes_makes_one_linked_review_task(setup):
    vijay = setup["people"]["vijay"]
    # Hiral creates a task for Vijay; its details are saved by someone who can open it (a task assigned to someone
    # is private to them, plane.utils.work_item_visibility), here Vijay
    issue_id = _create(setup, setup["hiral"], vijay, priority="high")
    body = _save(setup, setup["vijay"], issue_id, **DETAILS, create_code_review=True, project_phase="Phase-2")

    assert _reviews().count() == 1
    review = _reviews().get()
    assert body["code_review_task_id"] == str(review.id)
    assert review.name == "Code Review - Buy number"
    assert review.project_id == setup["project"].id
    assert review.state_id == setup["open"].id
    assert review.priority == "high"
    assert review.parent_id is None
    assert review.start_date == review.target_date
    assert abs((review.start_date - date.today()).days) <= 1
    assert review.created_by_id == vijay.id
    assert set(IssueAssignee.objects.filter(issue=review).values_list("assignee_id", flat=True)) == {vijay.id}

    detail = IssueTaskDetail.objects.get(issue=review)
    assert detail.task_type == "Code Review"
    assert detail.technology == "ReactJs"
    assert detail.git_url == "NA"
    assert detail.create_code_review is None
    assert detail.not_in_project_plan is False
    assert detail.project_phase == "" and detail.requested_by_id is None and detail.progress is None
    assert detail.code_review_url == "" and detail.code_review_comments == "" and detail.build_version == ""

    relation = IssueRelation.objects.get(related_issue=review)
    assert str(relation.issue_id) == issue_id and relation.relation_type == "relates_to"

    # the assignee sees it, with the task among its relations
    response = setup["vijay"].get(_issues_url(setup, review.id))
    assert response.status_code == status.HTTP_200_OK, response.content
    relations = setup["vijay"].get(f"{_issues_url(setup, issue_id)}issue-relation/").json()
    assert str(review.id) in {item["id"] for item in relations["relates_to"]}


@pytest.mark.contract
@pytest.mark.parametrize("answer", [False, None, "missing"])
def test_no_or_empty_makes_none(setup, answer):
    issue_id = _create(setup, setup["hiral"], setup["people"]["hiral"])
    fields = dict(DETAILS) if answer == "missing" else {**DETAILS, "create_code_review": answer}
    body = _save(setup, setup["hiral"], issue_id, **fields)
    assert "code_review_task_id" not in body
    assert _reviews().count() == 0
    assert not IssueRelation.objects.exists()


@pytest.mark.contract
def test_turning_yes_later_makes_one_and_never_a_second(setup):
    client = setup["hiral"]
    issue_id = _create(setup, client, setup["people"]["hiral"])
    _save(setup, client, issue_id, **DETAILS, create_code_review=False)
    assert _reviews().count() == 0

    body = _save(setup, client, issue_id, create_code_review=True)
    assert "code_review_task_id" in body
    assert _reviews().count() == 1

    # saving the whole form again, or No then Yes again, doesn't make another
    assert "code_review_task_id" not in _save(setup, client, issue_id, **DETAILS, create_code_review=True)
    _save(setup, client, issue_id, create_code_review=False)
    assert "code_review_task_id" not in _save(setup, client, issue_id, create_code_review=True)
    assert _reviews().count() == 1
    assert IssueRelation.objects.count() == 1


@pytest.mark.contract
def test_the_review_task_does_not_make_its_own(setup):
    client = setup["hiral"]
    issue_id = _create(setup, client, setup["people"]["hiral"])
    _save(setup, client, issue_id, **DETAILS, create_code_review=True)
    review = _reviews().get()

    # its form saved as is, then with Yes picked on it
    _save(setup, client, review.id, task_type="Code Review", git_url="NA")
    body = _save(setup, client, review.id, create_code_review=True)
    assert "code_review_task_id" not in body
    assert Issue.all_objects.count() == 2
    assert IssueRelation.objects.count() == 1


@pytest.mark.contract
def test_creator_sees_it_like_the_task(setup):
    # unassigned work items are seen by their creator; assigned ones by their assignee only
    hiral = setup["people"]["hiral"]
    issue_id = _create(setup, setup["hiral"], hiral)
    _save(setup, setup["hiral"], issue_id, **DETAILS, create_code_review=True)
    review = _reviews().get()
    assert setup["hiral"].get(_issues_url(setup, review.id)).status_code == status.HTTP_200_OK
    assert setup["vijay"].get(_issues_url(setup, review.id)).status_code == status.HTTP_404_NOT_FOUND
    assert setup["vijay"].get(_issues_url(setup, issue_id)).status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.contract
def test_assignee_from_outside_the_project_stays_a_member(setup):
    manoj = _user(setup["workspace"], "Manoj")
    issue_id = _create(setup, setup["hiral"], manoj)
    _save(setup, _client(manoj), issue_id, **DETAILS, create_code_review=True)
    review = _reviews().get()
    assert ProjectMember.objects.filter(project=setup["project"], member=manoj, is_active=True).exists()
    assert _client(manoj).get(_issues_url(setup, review.id)).status_code == status.HTTP_200_OK
