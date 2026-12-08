# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Variance Workplace features on /api/v1/ (plane.api.views.workplace): the app's own views, signed in with an API
token. Paths follow the app's (plane.app.urls), with `work-items` for `issues` as elsewhere in /api/v1/."""

from django.urls import path

from plane.api.views.workplace import (
    AttendanceReportAPIEndpoint,
    ContextEndpoint,
    HolidayAPIEndpoint,
    HolidayDetailAPIEndpoint,
    MilestoneAPIEndpoint,
    MilestoneAvailableWorkItemAPIEndpoint,
    MilestoneDetailAPIEndpoint,
    MilestoneOptionsAPIEndpoint,
    MilestoneWorkItemAPIEndpoint,
    MyAccessAPIEndpoint,
    MyActiveProjectsAPIEndpoint,
    ProjectDetailAPIEndpoint,
    ProjectDetailOptionsAPIEndpoint,
    ProjectTimeEstimatesAPIEndpoint,
    TaskDetailAPIEndpoint,
    TaskDetailOptionsAPIEndpoint,
    TaskPeopleAPIEndpoint,
    TicketApprovalAPIEndpoint,
    TicketCommentAPIEndpoint,
    TicketCommentDetailAPIEndpoint,
    TicketDetailAPIEndpoint,
    TicketHistoryAPIEndpoint,
    TicketListCreateAPIEndpoint,
    TicketMetaAPIEndpoint,
    TicketSummaryAPIEndpoint,
    TimeEstimateAPIEndpoint,
    TimesheetAPIEndpoint,
    TimesheetEntryAPIEndpoint,
    WorkItemMilestoneAPIEndpoint,
    WorkLogDetailAPIEndpoint,
    WorkLogListCreateAPIEndpoint,
    WorkLogReportAPIEndpoint,
    WorkLogReportDetailAPIEndpoint,
    WorkLogReportMonthlyAPIEndpoint,
    WorkLogReportOptionsAPIEndpoint,
    WorkLogTimerAPIEndpoint,
    WorkLogTimerResumeAPIEndpoint,
    WorkLogTimerSaveAPIEndpoint,
    WorkLogTimerStartAPIEndpoint,
    WorkLogTimerStopAPIEndpoint,
    WorkspaceMilestoneAPIEndpoint,
    WorkspaceMilestoneDetailAPIEndpoint,
    WorkspaceWorkItemsAPIViewSet,
)

WORKSPACE = "workspaces/<str:slug>/"
PROJECT = WORKSPACE + "projects/<uuid:project_id>/"
WORK_ITEM = PROJECT + "work-items/<uuid:issue_id>/"

urlpatterns = [
    # who the token belongs to and its workspace
    path("users/me/context/", ContextEndpoint.as_view(http_method_names=["get"]), name="api-users-me-context"),
    # ------------------------------------------------------------ time tracking
    path(WORK_ITEM + "worklogs/", WorkLogListCreateAPIEndpoint.as_view(), name="api-work-item-worklogs"),
    path(WORK_ITEM + "worklogs/<uuid:pk>/", WorkLogDetailAPIEndpoint.as_view(), name="api-work-item-worklog-detail"),
    path(WORK_ITEM + "worklog-timer/", WorkLogTimerStartAPIEndpoint.as_view(), name="api-work-item-timer-start"),
    path(WORK_ITEM + "time-estimate/", TimeEstimateAPIEndpoint.as_view(), name="api-work-item-time-estimate"),
    path(PROJECT + "time-estimates/", ProjectTimeEstimatesAPIEndpoint.as_view(), name="api-project-time-estimates"),
    path(WORKSPACE + "worklog-timer/", WorkLogTimerAPIEndpoint.as_view(), name="api-worklog-timer"),
    path(WORKSPACE + "worklog-timer/stop/", WorkLogTimerStopAPIEndpoint.as_view(), name="api-worklog-timer-stop"),
    path(
        WORKSPACE + "worklog-timer/resume/", WorkLogTimerResumeAPIEndpoint.as_view(), name="api-worklog-timer-resume"
    ),
    path(WORKSPACE + "worklog-timer/save/", WorkLogTimerSaveAPIEndpoint.as_view(), name="api-worklog-timer-save"),
    path(WORKSPACE + "timesheet/", TimesheetAPIEndpoint.as_view(), name="api-timesheet"),
    path(WORKSPACE + "timesheet/<uuid:pk>/", TimesheetEntryAPIEndpoint.as_view(), name="api-timesheet-entry"),
    path(WORKSPACE + "my-active-projects/", MyActiveProjectsAPIEndpoint.as_view(), name="api-my-active-projects"),
    # ------------------------------------------------------------ reports
    path(WORKSPACE + "worklog-reports/", WorkLogReportAPIEndpoint.as_view(), name="api-worklog-reports"),
    path(
        WORKSPACE + "worklog-reports/monthly/",
        WorkLogReportMonthlyAPIEndpoint.as_view(),
        name="api-worklog-report-monthly",
    ),
    path(
        WORKSPACE + "worklog-reports/worklogs/",
        WorkLogReportDetailAPIEndpoint.as_view(),
        name="api-worklog-report-worklogs",
    ),
    path(
        WORKSPACE + "worklog-reports/options/",
        WorkLogReportOptionsAPIEndpoint.as_view(),
        name="api-worklog-report-options",
    ),
    path(
        WORKSPACE + "worklog-reports/attendance/",
        AttendanceReportAPIEndpoint.as_view(),
        name="api-worklog-report-attendance",
    ),
    # ------------------------------------------------------------ milestones
    path(WORKSPACE + "milestone-options/", MilestoneOptionsAPIEndpoint.as_view(), name="api-milestone-options"),
    path(WORKSPACE + "milestones/", WorkspaceMilestoneAPIEndpoint.as_view(), name="api-workspace-milestones"),
    path(
        WORKSPACE + "milestones/<uuid:pk>/",
        WorkspaceMilestoneDetailAPIEndpoint.as_view(),
        name="api-workspace-milestone-detail",
    ),
    path(PROJECT + "milestones/", MilestoneAPIEndpoint.as_view(), name="api-project-milestones"),
    path(PROJECT + "milestones/<uuid:pk>/", MilestoneDetailAPIEndpoint.as_view(), name="api-project-milestone-detail"),
    path(
        PROJECT + "milestones/<uuid:pk>/work-items/",
        MilestoneWorkItemAPIEndpoint.as_view(),
        name="api-project-milestone-work-items",
    ),
    path(
        PROJECT + "milestones/<uuid:pk>/available-work-items/",
        MilestoneAvailableWorkItemAPIEndpoint.as_view(),
        name="api-project-milestone-available-work-items",
    ),
    path(WORK_ITEM + "milestone/", WorkItemMilestoneAPIEndpoint.as_view(), name="api-work-item-milestone"),
    # ------------------------------------------------------------ tickets (helpdesk); none of them can be deleted
    path(WORKSPACE + "tickets/", TicketListCreateAPIEndpoint.as_view(), name="api-tickets"),
    path(WORKSPACE + "tickets/meta/", TicketMetaAPIEndpoint.as_view(), name="api-ticket-meta"),
    path(WORKSPACE + "tickets/summary/", TicketSummaryAPIEndpoint.as_view(), name="api-ticket-summary"),
    path(WORKSPACE + "tickets/<uuid:ticket_id>/", TicketDetailAPIEndpoint.as_view(), name="api-ticket-detail"),
    path(
        WORKSPACE + "tickets/<uuid:ticket_id>/approval/",
        TicketApprovalAPIEndpoint.as_view(),
        name="api-ticket-approval",
    ),
    path(
        WORKSPACE + "tickets/<uuid:ticket_id>/comments/",
        TicketCommentAPIEndpoint.as_view(),
        name="api-ticket-comments",
    ),
    path(
        WORKSPACE + "tickets/<uuid:ticket_id>/comments/<uuid:comment_id>/",
        TicketCommentDetailAPIEndpoint.as_view(),
        name="api-ticket-comment-detail",
    ),
    path(
        WORKSPACE + "tickets/<uuid:ticket_id>/history/",
        TicketHistoryAPIEndpoint.as_view(),
        name="api-ticket-history",
    ),
    # ------------------------------------------------------------ holidays
    path(WORKSPACE + "holidays/", HolidayAPIEndpoint.as_view(), name="api-holidays"),
    path(WORKSPACE + "holidays/<uuid:pk>/", HolidayDetailAPIEndpoint.as_view(), name="api-holiday-detail"),
    # ------------------------------------------------------------ Workplace fields on tasks and projects
    path(WORKSPACE + "task-detail-options/", TaskDetailOptionsAPIEndpoint.as_view(), name="api-task-detail-options"),
    path(WORK_ITEM + "task-detail/", TaskDetailAPIEndpoint.as_view(), name="api-work-item-task-detail"),
    path(
        WORKSPACE + "project-detail-options/",
        ProjectDetailOptionsAPIEndpoint.as_view(),
        name="api-project-detail-options",
    ),
    path(PROJECT + "project-detail/", ProjectDetailAPIEndpoint.as_view(), name="api-project-detail"),
    # ------------------------------------------------------------ access and people
    path(WORKSPACE + "access-control/me/", MyAccessAPIEndpoint.as_view(), name="api-access-me"),
    path(
        WORKSPACE + "access-control/me/task-people/",
        TaskPeopleAPIEndpoint.as_view(),
        name="api-access-me-task-people",
    ),
    # ------------------------------------------------------------ work items across projects (the app's global views)
    path(
        WORKSPACE + "all-work-items/",
        WorkspaceWorkItemsAPIViewSet.as_view({"get": "list"}),
        name="api-all-work-items",
    ),
]
