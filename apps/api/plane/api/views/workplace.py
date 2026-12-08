# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Variance Workplace features on the public API (/api/v1/), for the AI assistant (the MCP server) and other API clients.

Every endpoint here is the web app's own view (plane.app.views) answering requests signed with an API token instead
of a browser session. Nothing is reimplemented: the same role checks, role-based access (plane.utils.rbac), private
work item visibility (plane.utils.work_item_visibility) and ticket isolation apply, so a token can do exactly what its
owner can do in the app, and no more.

`ContextEndpoint` is the one view of its own: who a token belongs to and which workspace it is for, which the MCP
server asks on connect.
"""

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.api.middleware.api_authentication import APIKeyAuthentication
from plane.api.rate_limit import ApiKeyRateThrottle
from plane.app.views.holiday.base import HolidayDetailEndpoint, HolidayEndpoint
from plane.app.views.milestone.base import (
    MilestoneAvailableWorkItemEndpoint,
    MilestoneDetailEndpoint,
    MilestoneEndpoint,
    MilestoneOptionsEndpoint,
    MilestoneWorkItemEndpoint,
    WorkItemMilestoneEndpoint,
    WorkspaceMilestoneDetailEndpoint,
    WorkspaceMilestoneEndpoint,
)
from plane.app.views.project_detail.base import ProjectDetailEndpoint, ProjectDetailOptionsEndpoint
from plane.app.views.rbac.base import MyAccessEndpoint
from plane.app.views.rbac.task_people import TaskFilterPeopleEndpoint
from plane.app.views.task_detail.base import IssueTaskDetailEndpoint, TaskDetailOptionsEndpoint
from plane.app.views.ticket.base import (
    TicketApprovalEndpoint,
    TicketCommentDetailEndpoint,
    TicketCommentEndpoint,
    TicketDetailEndpoint,
    TicketHistoryEndpoint,
    TicketListCreateEndpoint,
    TicketMetaEndpoint,
    TicketSummaryEndpoint,
)
from plane.app.views.view.base import WorkspaceViewIssuesViewSet
from plane.app.views.worklog.active_projects import MyActiveProjectsEndpoint
from plane.app.views.worklog.analytics import WorkLogReportOptionsEndpoint
from plane.app.views.worklog.attendance import AttendanceReportEndpoint
from plane.app.views.worklog.base import (
    IssueWorkLogDetailEndpoint,
    IssueWorkLogEndpoint,
    IssueWorkLogTimerStartEndpoint,
    WorkspaceWorkLogTimerEndpoint,
    WorkspaceWorkLogTimerResumeEndpoint,
    WorkspaceWorkLogTimerSaveEndpoint,
    WorkspaceWorkLogTimerStopEndpoint,
)
from plane.app.views.worklog.estimate import IssueTimeEstimateEndpoint, ProjectTimeEstimatesEndpoint
from plane.app.views.worklog.report import (
    WorkLogReportDetailEndpoint,
    WorkLogReportEndpoint,
    WorkLogReportMonthlyEndpoint,
)
from plane.app.views.worklog.timesheet import TimesheetEndpoint, TimesheetEntryEndpoint
from plane.db.models import APIToken, Profile, WorkspaceMember

from .base import BaseAPIView


class APITokenAccess:
    """Signs requests in with an API token (X-Api-Key) and rate-limits them per token, as every /api/v1/ view does."""

    authentication_classes = [APIKeyAuthentication]

    def get_throttles(self):
        return [ApiKeyRateThrottle()]


def api_view(view):
    """`view` (an app view) for /api/v1/: the same view, signed in with an API token."""
    return type(view.__name__, (APITokenAccess, view), {"__module__": __name__, "__doc__": view.__doc__})


def serialize_workspace(workspace):
    return {"id": str(workspace.id), "slug": workspace.slug, "name": workspace.name}


class ContextEndpoint(BaseAPIView):
    """Who the token belongs to, and the workspace it works in.

    `workspace` is the token's own workspace (tokens from "Sign in with Workplace" are made for one), else the one the
    person last used, else their first; null when they belong to none. `workspaces` lists every workspace they are an
    active member of."""

    def get(self, request):
        user = request.user
        memberships = (
            WorkspaceMember.objects.filter(member=user, is_active=True, workspace__deleted_at__isnull=True)
            .select_related("workspace")
            .order_by("workspace__created_at")
        )
        workspaces = [membership.workspace for membership in memberships]
        member_of = {workspace.id for workspace in workspaces}

        # APIKeyAuthentication leaves the token itself in request.auth
        token = request.auth if isinstance(request.auth, str) else None
        token_workspace_id = (
            APIToken.objects.filter(token=token).values_list("workspace_id", flat=True).first() if token else None
        )
        if token_workspace_id and token_workspace_id not in member_of:
            # the token was made for a workspace its owner has since left: it opens nothing
            return Response(
                {"error": "This token's workspace is no longer one of yours."}, status=status.HTTP_403_FORBIDDEN
            )
        last_workspace_id = Profile.objects.filter(user=user).values_list("last_workspace_id", flat=True).first()
        chosen = None
        for candidate in (token_workspace_id, last_workspace_id):
            if candidate in member_of:
                chosen = next(workspace for workspace in workspaces if workspace.id == candidate)
                break
        if chosen is None and workspaces:
            chosen = workspaces[0]

        return Response(
            {
                "user": {
                    "id": str(user.id),
                    "email": user.email,
                    "display_name": user.display_name,
                    "first_name": user.first_name,
                    "last_name": user.last_name,
                    "user_timezone": user.user_timezone,
                },
                "workspace": serialize_workspace(chosen) if chosen else None,
                "workspaces": [serialize_workspace(workspace) for workspace in workspaces],
            },
            status=status.HTTP_200_OK,
        )


# ---------------------------------------------------------------- time tracking
WorkLogListCreateAPIEndpoint = api_view(IssueWorkLogEndpoint)
WorkLogDetailAPIEndpoint = api_view(IssueWorkLogDetailEndpoint)
WorkLogTimerStartAPIEndpoint = api_view(IssueWorkLogTimerStartEndpoint)
WorkLogTimerAPIEndpoint = api_view(WorkspaceWorkLogTimerEndpoint)
WorkLogTimerStopAPIEndpoint = api_view(WorkspaceWorkLogTimerStopEndpoint)
WorkLogTimerResumeAPIEndpoint = api_view(WorkspaceWorkLogTimerResumeEndpoint)
WorkLogTimerSaveAPIEndpoint = api_view(WorkspaceWorkLogTimerSaveEndpoint)
TimeEstimateAPIEndpoint = api_view(IssueTimeEstimateEndpoint)
ProjectTimeEstimatesAPIEndpoint = api_view(ProjectTimeEstimatesEndpoint)
TimesheetAPIEndpoint = api_view(TimesheetEndpoint)
TimesheetEntryAPIEndpoint = api_view(TimesheetEntryEndpoint)
MyActiveProjectsAPIEndpoint = api_view(MyActiveProjectsEndpoint)

# ---------------------------------------------------------------- reports
WorkLogReportAPIEndpoint = api_view(WorkLogReportEndpoint)
WorkLogReportMonthlyAPIEndpoint = api_view(WorkLogReportMonthlyEndpoint)
WorkLogReportDetailAPIEndpoint = api_view(WorkLogReportDetailEndpoint)
WorkLogReportOptionsAPIEndpoint = api_view(WorkLogReportOptionsEndpoint)
AttendanceReportAPIEndpoint = api_view(AttendanceReportEndpoint)

# ---------------------------------------------------------------- milestones
MilestoneOptionsAPIEndpoint = api_view(MilestoneOptionsEndpoint)
WorkspaceMilestoneAPIEndpoint = api_view(WorkspaceMilestoneEndpoint)
WorkspaceMilestoneDetailAPIEndpoint = api_view(WorkspaceMilestoneDetailEndpoint)
MilestoneAPIEndpoint = api_view(MilestoneEndpoint)
MilestoneDetailAPIEndpoint = api_view(MilestoneDetailEndpoint)
MilestoneWorkItemAPIEndpoint = api_view(MilestoneWorkItemEndpoint)
MilestoneAvailableWorkItemAPIEndpoint = api_view(MilestoneAvailableWorkItemEndpoint)
WorkItemMilestoneAPIEndpoint = api_view(WorkItemMilestoneEndpoint)

# ---------------------------------------------------------------- tickets (helpdesk)
TicketListCreateAPIEndpoint = api_view(TicketListCreateEndpoint)
TicketMetaAPIEndpoint = api_view(TicketMetaEndpoint)
TicketSummaryAPIEndpoint = api_view(TicketSummaryEndpoint)
TicketDetailAPIEndpoint = api_view(TicketDetailEndpoint)
TicketApprovalAPIEndpoint = api_view(TicketApprovalEndpoint)
TicketCommentAPIEndpoint = api_view(TicketCommentEndpoint)
TicketCommentDetailAPIEndpoint = api_view(TicketCommentDetailEndpoint)
TicketHistoryAPIEndpoint = api_view(TicketHistoryEndpoint)

# ---------------------------------------------------------------- holidays
HolidayAPIEndpoint = api_view(HolidayEndpoint)
HolidayDetailAPIEndpoint = api_view(HolidayDetailEndpoint)

# ---------------------------------------------------------------- Workplace fields on tasks and projects
TaskDetailOptionsAPIEndpoint = api_view(TaskDetailOptionsEndpoint)
TaskDetailAPIEndpoint = api_view(IssueTaskDetailEndpoint)
ProjectDetailOptionsAPIEndpoint = api_view(ProjectDetailOptionsEndpoint)
ProjectDetailAPIEndpoint = api_view(ProjectDetailEndpoint)

# ---------------------------------------------------------------- access and people
MyAccessAPIEndpoint = api_view(MyAccessEndpoint)
TaskPeopleAPIEndpoint = api_view(TaskFilterPeopleEndpoint)

# ---------------------------------------------------------------- work items across projects (Your work / global views)
WorkspaceWorkItemsAPIViewSet = api_view(WorkspaceViewIssuesViewSet)
