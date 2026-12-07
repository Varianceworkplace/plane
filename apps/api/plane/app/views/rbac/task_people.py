# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Project Tasks › Assigned to: the people a person can pick there (user's request, 7 Dec 2026).

Only the people whose tasks the person can see: themselves, and the assignees of the tasks their access reaches (for
a Junior: the tasks they created and gave to someone else; for a Senior or a PM: their team's too). HR, admins and
anyone whose role sees every task can pick anyone. A list of only themselves means the filter isn't shown at all.
"""

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, IssueAssignee, WorkspaceMember
from plane.utils.rbac import rbac_profile


def task_filter_people(request, slug):
    """The ids of the people whose tasks `request.user` can see, or None for everyone."""
    profile = rbac_profile(request, slug)
    if profile is None or profile.is_admin or "all" in profile.scopes("work_items", "view"):
        return None
    visible = Issue.issue_objects.filter(workspace__slug=slug).filter(profile.work_item_q("view"))
    assignees = IssueAssignee.objects.filter(issue__in=visible.values("id"), deleted_at__isnull=True).values_list(
        "assignee_id", flat=True
    )
    active = WorkspaceMember.objects.filter(workspace__slug=slug, is_active=True).values_list("member_id", flat=True)
    return ({request.user.id} | set(assignees)) & (set(active) | {request.user.id})


class TaskFilterPeopleEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        people = task_filter_people(request, slug)
        return Response(
            {"people": None if people is None else sorted(str(person) for person in people)},
            status=status.HTTP_200_OK,
        )
