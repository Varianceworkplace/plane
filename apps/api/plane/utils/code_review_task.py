# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
"Create code review task": a project task saved with that field set to Yes gets one extra project task for its code
review, as Workplace (vTiger) did:

  * name "Code Review - <task name>", type Code Review, status Open, the task's priority, technology, project and
    assignee(s) or team, start and end date today (the creator's time zone), Git URL "NA"; everything else empty;
  * linked to the task with a "relates to" relation (not as a sub-task: the Project Tasks list hides sub-tasks).

It's made when the field turns Yes (on create, or on a later edit), once: a task already linked to its review task
doesn't get another one, and a Code Review task never gets one of its own.
"""

# Python imports
import json
from zoneinfo import ZoneInfo

# Django imports
from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

# Module imports
from plane.db.models import Issue, IssueAssignee, IssueRelation, IssueTaskDetail, State
from plane.db.models.rbac import add_assignees_to_project
from plane.utils.work_item_visibility import all_work_items

CODE_REVIEW_TYPE = "Code Review"
CODE_REVIEW_PREFIX = "Code Review - "
OPEN_STATE_NAME = "Open"
NO_GIT_URL = "NA"


def code_review_name(name):
    return f"{CODE_REVIEW_PREFIX}{name}"[:255]


def existing_code_review_task(issue):
    """The review task already made for `issue`, if any: a task related to it, of type Code Review, named after it."""
    related_ids = set()
    pairs = IssueRelation.objects.filter(
        Q(issue_id=issue.id) | Q(related_issue_id=issue.id), relation_type="relates_to"
    ).values_list("issue_id", "related_issue_id")
    for issue_id, related_id in pairs:
        related_ids.add(related_id if issue_id == issue.id else issue_id)
    if not related_ids:
        return None
    with all_work_items():
        return Issue.all_objects.filter(
            pk__in=related_ids,
            deleted_at__isnull=True,
            name__startswith=CODE_REVIEW_PREFIX,
            task_detail__task_type=CODE_REVIEW_TYPE,
        ).first()


def _today_for(user):
    try:
        return timezone.now().astimezone(ZoneInfo(user.user_timezone or "UTC")).date()
    except Exception:
        return timezone.localdate()


def _open_state(project_id):
    states = State.objects.filter(project_id=project_id, is_triage=False)
    return states.filter(name__iexact=OPEN_STATE_NAME).first() or states.filter(default=True).first()


def create_code_review_task(issue, detail, user, origin=None):
    """Makes the review task of `issue` (whose task details are `detail`) unless it has one. Returns it, or None.

    Runs inside the caller's transaction; the original task's row is locked so two saves at once make only one."""
    if detail.task_type == CODE_REVIEW_TYPE:
        return None
    with all_work_items():
        Issue.all_objects.select_for_update().filter(pk=issue.pk).first()
    if existing_code_review_task(issue):
        return None

    with all_work_items():
        assignee_ids = list(IssueAssignee.objects.filter(issue_id=issue.id).values_list("assignee_id", flat=True))
    today = _today_for(user)
    review = Issue.objects.create(
        name=code_review_name(issue.name),
        project_id=issue.project_id,
        workspace_id=issue.workspace_id,
        state=_open_state(issue.project_id),
        priority=issue.priority,
        start_date=today,
        target_date=today,
        assignee_team_id=issue.assignee_team_id,
        created_by=user,
        updated_by=user,
    )
    if assignee_ids:
        IssueAssignee.objects.bulk_create(
            [
                IssueAssignee(
                    assignee_id=assignee_id,
                    issue=review,
                    project_id=issue.project_id,
                    workspace_id=issue.workspace_id,
                    created_by=user,
                    updated_by=user,
                )
                for assignee_id in assignee_ids
            ]
        )
        add_assignees_to_project(issue.workspace_id, issue.project_id, assignee_ids)
    IssueTaskDetail.objects.create(
        project_id=issue.project_id,
        workspace_id=issue.workspace_id,
        issue=review,
        task_type=CODE_REVIEW_TYPE,
        technology=detail.technology,
        not_in_project_plan=False,
        git_url=NO_GIT_URL,
        create_code_review=None,
        created_by=user,
        updated_by=user,
    )
    IssueRelation.objects.create(
        issue=issue,
        related_issue=review,
        relation_type="relates_to",
        project_id=issue.project_id,
        workspace_id=issue.workspace_id,
        created_by=user,
        updated_by=user,
    )

    def record_activity():
        from plane.bgtasks.issue_activities_task import issue_activity

        epoch = int(timezone.now().timestamp())
        issue_activity.delay(
            type="issue.activity.created",
            requested_data=json.dumps(
                {"name": review.name, "assignee_ids": [str(a) for a in assignee_ids]}, cls=DjangoJSONEncoder
            ),
            actor_id=str(user.id),
            issue_id=str(review.id),
            project_id=str(issue.project_id),
            current_instance=None,
            epoch=epoch,
            # nobody is notified about a task given to a group, as on create
            notification=issue.assignee_team_id is None,
            origin=origin,
        )
        issue_activity.delay(
            type="issue_relation.activity.created",
            requested_data=json.dumps({"issues": [str(review.id)], "relation_type": "relates_to"}),
            actor_id=str(user.id),
            issue_id=str(issue.id),
            project_id=str(issue.project_id),
            current_instance=None,
            epoch=epoch,
            notification=False,
            origin=origin,
        )

    transaction.on_commit(record_activity)
    return review
