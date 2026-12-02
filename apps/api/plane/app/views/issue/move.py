# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Moving a project task to another project: "Related to" in the task's Update dialog (user's request, 2 Dec 2026).

The task, and its sub-tasks with it, go to the other project with everything of theirs: comments, files, links,
history, time entries (the Time Sheet and Reports count them for the new project from then on), timer, expected time
and task details. Each gets the next task number of the new project (its old number stops working). What belongs to
a project is matched in the new one:
  * status: the one of the same name, else the new project's default of the same kind, else its default status;
  * labels: the ones of the same name; the others come off;
  * milestone, cycle, module and estimate: cleared (they're the old project's);
  * parent: kept only when it's in the new project too.
With role-based access on, the assignees become members of the new project (as on assigning).
"""

# Python imports
import time

# Django imports
from django.db import connection, transaction
from django.db.models import Max
from django.utils import timezone

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import (
    CommentReaction,
    CycleIssue,
    FileAsset,
    Issue,
    IssueActivity,
    IssueAssignee,
    IssueLabel,
    IssueSequence,
    Label,
    MilestoneWorkItem,
    ModuleIssue,
    Project,
    ProjectMember,
    State,
    WorkspaceMember,
)
from plane.db.models.rbac import make_assignee_project_member
from plane.utils.rbac import rbac_profile
from plane.utils.uuid import convert_uuid_to_integer

# rows of a task that go with it by their `issue` link; the ones matched or cleared are handled on their own
HANDLED_ON_THEIR_OWN = {IssueLabel, IssueSequence, CycleIssue, ModuleIssue, MilestoneWorkItem}


def task_and_subtasks(issue):
    """The task first, then its sub-tasks at every level (not deleted ones)."""
    ids, frontier = [issue.id], [issue.id]
    while frontier:
        frontier = [
            child
            for child in Issue.all_objects.filter(parent_id__in=frontier, deleted_at__isnull=True).values_list(
                "id", flat=True
            )
            if child not in ids
        ]
        ids.extend(frontier)
    return ids


def matching_state(state, target_states):
    """The new project's status for a task in `state`: same name, else same kind (its default first), else default."""
    if state:
        for candidate in target_states:
            if candidate.name.strip().lower() == state.name.strip().lower():
                return candidate
        same_group = [candidate for candidate in target_states if candidate.group == state.group]
        if same_group:
            return next((candidate for candidate in same_group if candidate.default), same_group[0])
    return next((candidate for candidate in target_states if candidate.default), target_states[0])


def identifier(project, sequence_id):
    return f"{project.identifier}-{sequence_id}"


class IssueMoveProjectEndpoint(BaseAPIView):
    # role-based access: the task in the URL must be one the person may change
    rbac_work_item_actions = {"POST": "edit"}

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def post(self, request, slug, project_id, issue_id):
        issue = Issue.objects.filter(
            pk=issue_id, project_id=project_id, workspace__slug=slug, deleted_at__isnull=True
        ).first()
        if issue is None:
            return Response({"error": "Project task not found."}, status=status.HTTP_404_NOT_FOUND)
        source = issue.project
        target = Project.all_objects.filter(
            pk=request.data.get("project_id"), workspace_id=issue.workspace_id, archived_at__isnull=True
        ).first()
        if target is None:
            return Response({"error": "Pick a project to move it to."}, status=status.HTTP_400_BAD_REQUEST)
        if target.id == source.id:
            return Response({"error": "It's already in this project."}, status=status.HTTP_400_BAD_REQUEST)

        moved_ids = task_and_subtasks(issue)
        error = self.cant_move(request, slug, moved_ids, target)
        if error:
            return Response({"error": error}, status=status.HTTP_403_FORBIDDEN)

        target_states = list(State.objects.filter(project=target, is_triage=False).order_by("sequence"))
        if not target_states:
            return Response(
                {"error": f"{target.name} has no statuses to put the task in."}, status=status.HTTP_400_BAD_REQUEST
            )

        now = timezone.now()
        with transaction.atomic():
            # task numbers as Issue.save gives them, under the same lock
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_advisory_xact_lock(%s)", [convert_uuid_to_integer(target.id)])
            next_sequence = (
                IssueSequence.objects.filter(project=target).aggregate(largest=Max("sequence"))["largest"] or 0
            ) + 1
            moved = {item.id: item for item in Issue.all_objects.filter(pk__in=moved_ids).select_related("state")}
            renumbered = []
            for item_id in moved_ids:
                item = moved[item_id]
                old_identifier = identifier(source, item.sequence_id)
                changes = {
                    "project_id": target.id,
                    "sequence_id": next_sequence,
                    "state_id": matching_state(item.state, target_states).id,
                    "estimate_point_id": None,
                    "updated_at": now,
                    "updated_by_id": request.user.id,
                }
                # the task keeps its parent only within the new project; sub-tasks keep theirs (they move too)
                if item_id == issue.id and item.parent_id and item.parent_id not in moved:
                    if not Issue.all_objects.filter(pk=item.parent_id, project=target).exists():
                        changes["parent_id"] = None
                Issue.all_objects.filter(pk=item_id).update(**changes)
                IssueSequence.objects.filter(issue_id=item_id).update(project=target, sequence=next_sequence)
                renumbered.append((item_id, old_identifier, identifier(target, next_sequence)))
                next_sequence += 1

            self.match_labels(moved_ids, target, now)
            # the old project's milestone, cycle and module
            for model in (CycleIssue, ModuleIssue, MilestoneWorkItem):
                model._base_manager.filter(issue_id__in=moved_ids, deleted_at__isnull=True).update(deleted_at=now)
            # everything else of the tasks goes with them
            for relation in Issue._meta.related_objects:
                model = relation.related_model
                if relation.field.name != "issue" or model in HANDLED_ON_THEIR_OWN:
                    continue
                if any(field.name == "project" for field in model._meta.concrete_fields):
                    model._base_manager.filter(issue_id__in=moved_ids).update(project_id=target.id)
            FileAsset._base_manager.filter(comment__issue_id__in=moved_ids).update(project_id=target.id)
            CommentReaction._base_manager.filter(comment__issue_id__in=moved_ids).update(project_id=target.id)

            for item_id, old_identifier, new_identifier in renumbered:
                IssueActivity.objects.create(
                    issue_id=item_id,
                    project_id=target.id,
                    workspace_id=issue.workspace_id,
                    actor=request.user,
                    verb="updated",
                    field="project",
                    old_value=f"{source.name} ({old_identifier})",
                    new_value=f"{target.name} ({new_identifier})",
                    old_identifier=source.id,
                    new_identifier=target.id,
                    comment=f"moved the project task from {old_identifier} to {new_identifier}",
                    epoch=time.time(),
                )

            assignees = set(
                IssueAssignee.objects.filter(issue_id__in=moved_ids, deleted_at__isnull=True).values_list(
                    "assignee_id", flat=True
                )
            )
            for person in assignees:
                make_assignee_project_member(issue.workspace_id, target.id, person)

        issue.refresh_from_db()
        return Response(
            {
                "id": str(issue.id),
                "project_id": str(target.id),
                "sequence_id": issue.sequence_id,
                "state_id": str(issue.state_id),
                "identifier": identifier(target, issue.sequence_id),
                "moved_ids": [str(item_id) for item_id in moved_ids],
            },
            status=status.HTTP_200_OK,
        )

    def cant_move(self, request, slug, moved_ids, target):
        """Why the person can't move these tasks to `target`, or None: they must be able to change every one of them
        and to add project tasks in the new project. Tickets stay in their ticket projects."""
        if (
            target.is_ticket_project
            or Project.all_objects.filter(project_issue__id__in=moved_ids, is_ticket_project=True).exists()
        ):
            return "Tickets can't be moved between projects."
        profile = rbac_profile(request, slug)
        if profile is not None:
            for item in Issue.all_objects.filter(pk__in=moved_ids):
                if not profile.can_on_work_item("edit", item):
                    return "You can't change this project task or one of its sub-tasks."
            if not profile.can_create_work_item(target.id):
                return f"You can't add project tasks to {target.name}."
            return None
        is_workspace_admin = WorkspaceMember.objects.filter(
            workspace_id=target.workspace_id, member=request.user, role=ROLE.ADMIN.value, is_active=True
        ).exists()
        if (
            not is_workspace_admin
            and not ProjectMember.objects.filter(
                project=target, member=request.user, role__gte=ROLE.MEMBER.value, is_active=True
            ).exists()
        ):
            return f"You can't add project tasks to {target.name}."
        return None

    def match_labels(self, moved_ids, target, now):
        """Labels of the same name in the new project take the old ones' place; the others come off."""
        target_labels = {label.name.strip().lower(): label.id for label in Label.objects.filter(project=target)}
        kept = set()
        for row in IssueLabel._base_manager.filter(issue_id__in=moved_ids, deleted_at__isnull=True).select_related(
            "label"
        ):
            # a workspace-wide label stays as it is
            if row.label and row.label.project_id is None:
                IssueLabel._base_manager.filter(pk=row.pk).update(project_id=target.id)
                continue
            match = target_labels.get(row.label.name.strip().lower()) if row.label else None
            if match and (row.issue_id, match) not in kept:
                kept.add((row.issue_id, match))
                IssueLabel._base_manager.filter(pk=row.pk).update(label_id=match, project_id=target.id)
            else:
                IssueLabel._base_manager.filter(pk=row.pk).update(deleted_at=now)
