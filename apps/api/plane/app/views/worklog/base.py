# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Time tracking (worklogs).

  * A project admin turns time tracking on per project (Project.is_time_tracking_enabled).
  * Project admins and members log time on work items of that project: when they started and finished
    (date and time), a note, and the time spent (defaults to the gap between start and end, never more).
  * A worklog can be edited or deleted by the member who logged it, a project admin or a workspace admin.
  * Workspace admins review and download every worklog in the workspace (Settings > Worklogs).
  * Members can also start / stop a timer on a work item: one timer per member per workspace. Stopping
    freezes the end time; saving it (with a note) turns it into a worklog with start and end times.
"""

# Python imports
import csv
import io
import json
import time
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

# Django imports
from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.db.models.functions import Coalesce
from django.http import HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime

# Third party imports
from openpyxl import Workbook
from openpyxl.styles import Font
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import (
    MAX_WORKLOG_DURATION,
    HoursType,
    Issue,
    IssueActivity,
    IssueWorkLog,
    IssueWorkLogTimer,
    Project,
    ProjectMember,
    State,
    WorkspaceMember,
)
from plane.bgtasks.issue_activities_task import issue_activity
from plane.utils.csv_utils import sanitize_csv_row
from plane.utils.host import base_host
from plane.utils.rbac import access_for

DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 100


def format_duration(minutes):
    """90 -> "1h 30m", 0.1 -> "6s", 1.1 -> "1m 6s": seconds show when there are any (timers save to the second)."""
    total = max(0, round((minutes or 0) * 60))
    hours, rest = divmod(total, 3600)
    mins, secs = divmod(rest, 60)
    parts = [f"{hours}h"] if hours else []
    if mins or (hours and secs):
        parts.append(f"{mins}m")
    if secs:
        parts.append(f"{secs}s")
    return " ".join(parts) or "0m"


def serialize_user(user):
    return {
        "id": str(user.id),
        "display_name": user.display_name,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "avatar_url": user.avatar_url,
    }


def serialize_worklog(worklog):
    issue = worklog.issue
    project = worklog.project
    return {
        "id": str(worklog.id),
        "timesheet_no": worklog.timesheet_no,
        "duration": worklog.duration,
        "description": worklog.description,
        "hours_type": worklog.hours_type,
        "logged_by": serialize_user(worklog.logged_by),
        "issue": {
            "id": str(issue.id),
            "name": issue.name,
            "sequence_id": issue.sequence_id,
        },
        "project": {
            "id": str(project.id),
            "name": project.name,
            "identifier": project.identifier,
        },
        "started_at": worklog.started_at,
        "ended_at": worklog.ended_at,
        "created_at": worklog.created_at,
        "updated_at": worklog.updated_at,
    }


# How far past the server clock an end time may be (device clocks drift a little)
CLOCK_SKEW = timedelta(minutes=5)


def _parse_moment(value):
    """ISO datetime with a timezone offset, or None."""
    moment = parse_datetime(value) if isinstance(value, str) else None
    return moment if moment and not timezone.is_naive(moment) else None


def span_minutes(started_at, ended_at):
    """Whole minutes between start and end."""
    return int((ended_at - started_at).total_seconds() // 60)


def parse_worklog_payload(data, instance=None):
    """Returns (cleaned_data, errors).

    A new entry needs when the work started and ended (date and time) and a note; the time logged
    defaults to the gap between them and may be less (breaks), never more. `instance` makes it a
    partial update: only the fields sent are checked, against the entry's other values.
    """
    partial = instance is not None
    cleaned, errors = {}, {}

    times_sent = not partial or "started_at" in data or "ended_at" in data
    started_at = ended_at = None
    if times_sent:
        started_at = _parse_moment(data.get("started_at")) if "started_at" in data or not partial else None
        ended_at = _parse_moment(data.get("ended_at")) if "ended_at" in data or not partial else None
        if partial:
            started_at = started_at if "started_at" in data else instance.started_at
            ended_at = ended_at if "ended_at" in data else instance.ended_at
        if not started_at:
            errors["started_at"] = "Pick the date and time you started."
        if not ended_at:
            errors["ended_at"] = "Pick the date and time you finished."
        if started_at and ended_at:
            if ended_at <= started_at:
                errors["ended_at"] = "The end must be after the start."
            elif ended_at > timezone.now() + CLOCK_SKEW:
                errors["ended_at"] = "You can't log time that hasn't happened yet."
            else:
                cleaned["started_at"], cleaned["ended_at"] = started_at, ended_at

    if "duration" in data:
        try:
            duration = int(data.get("duration"))
        except (TypeError, ValueError):
            duration = None
    elif not partial:
        # default to the whole span
        duration = span_minutes(started_at, ended_at) if "started_at" in cleaned else None
    else:
        duration = instance.duration if "started_at" in cleaned else None
    if duration is not None or "duration" in data or (not partial and "started_at" in cleaned):
        if duration is None or duration < 1:
            errors["duration"] = "Enter a time greater than zero."
        elif duration > MAX_WORKLOG_DURATION:
            errors["duration"] = "A single entry can't be longer than 999h 59m."
        elif "started_at" in cleaned and duration > span_minutes(started_at, ended_at):
            errors["duration"] = (
                f"The time can't be more than the {format_duration(span_minutes(started_at, ended_at))} "
                "between start and end."
            )
        else:
            cleaned["duration"] = duration

    if "description" in data or not partial:
        description = data.get("description")
        if not isinstance(description, str) or not description.strip():
            errors["description"] = "Add a note about the work you did."
        else:
            cleaned["description"] = description.strip()

    # Hours Type: Regular Hours unless said otherwise (Extra Hours)
    if "hours_type" in data:
        hours_type = data.get("hours_type") or HoursType.REGULAR
        if hours_type not in HoursType.values:
            errors["hours_type"] = "Pick an hours type: Regular Hours or Extra Hours."
        else:
            cleaned["hours_type"] = hours_type
    return cleaned, errors


def is_project_or_workspace_admin(user, slug, project_id):
    return (
        ProjectMember.objects.filter(
            member=user, workspace__slug=slug, project_id=project_id, role=ROLE.ADMIN.value, is_active=True
        ).exists()
        or WorkspaceMember.objects.filter(
            member=user, workspace__slug=slug, role=ROLE.ADMIN.value, is_active=True
        ).exists()
    )


def record_worklog_deletion(user, worklog, timezone_name=None):
    """A line in the task's History for a deleted time entry: what it was (Timesheet No., time, day, whose) and who
    deleted it. Its day and times are as the deleting person saw them: their browser's time zone (?tz, as the Time
    Sheet uses), else their profile's. The entry itself is only marked deleted, so it can be restored."""
    tz = None
    for name in (timezone_name, getattr(user, "user_timezone", None), "UTC"):
        try:
            tz = ZoneInfo(name) if name else None
        except (ValueError, KeyError):
            tz = None
        if tz:
            break

    def clock(moment):
        return moment.astimezone(tz).strftime("%I:%M %p")

    when = (worklog.started_at or worklog.created_at).astimezone(tz).strftime("%d-%m-%Y")
    if worklog.started_at and worklog.ended_at:
        when += f", {clock(worklog.started_at)} – {clock(worklog.ended_at)}"
    owner = worklog.logged_by
    owner_name = f"{owner.first_name or ''} {owner.last_name or ''}".strip() or owner.display_name
    IssueActivity.objects.create(
        issue_id=worklog.issue_id,
        project_id=worklog.project_id,
        workspace_id=worklog.workspace_id,
        actor=user,
        verb="deleted",
        field="worklog",
        old_value=(
            f"{worklog.timesheet_no or 'Time entry'} · {format_duration(worklog.duration)} on {when}, "
            f"logged by {owner_name}"
        ),
        new_value="",
        old_identifier=worklog.id,
        comment="deleted a time entry",
        epoch=time.time(),
    )


DELETE_NOT_ALLOWED = "Only HR, Project Managers (their team's time) and workspace admins can delete time entries."


def can_delete_worklog(request, worklog):
    """Who may delete a time entry: plane.utils.rbac.AccessProfile.worklog_delete_people_ids (HR and workspace admins
    any, Project Managers their own and their team's, nobody else; editing keeps its own rule)."""
    return access_for(request, worklog.workspace_id).can_delete_worklog(worklog)


def touch_task(issue_id, user):
    """Time logged on a task, or its timer started, stopped or discarded, counts as changing the task: it becomes the
    task's last change (by that person, now), so lists sorted by Last updated show it first (user's request,
    3 Dec 2026)."""
    Issue.all_objects.filter(pk=issue_id).update(updated_at=timezone.now(), updated_by_id=user.id)


def delete_worklog(request, worklog):
    """One record behind the task's Worklogs, the Time Sheet and Reports: gone from all of them at once; the task's
    History keeps a line saying what it was and who deleted it."""
    with transaction.atomic():
        worklog.delete()
        record_worklog_deletion(request.user, worklog, (request.GET.get("tz") or "").strip() or None)
        touch_task(worklog.issue_id, request.user)


def worklog_queryset(slug):
    return (
        IssueWorkLog.objects.filter(
            workspace__slug=slug,
            project__is_ticket_project=False,
            project__deleted_at__isnull=True,
            issue__deleted_at__isnull=True,
        )
        .select_related("issue", "project", "logged_by")
        .order_by("-created_at")
    )


# ---------------------------------------------------------------- work item worklogs


class IssueWorkLogEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id, issue_id):
        worklogs = list(worklog_queryset(slug).filter(project_id=project_id, issue_id=issue_id))
        # Delete on each entry by its own rule (can_delete_worklog), Edit stays theirs or an admin's
        deletable = None
        if worklogs:
            deletable = access_for(request, worklogs[0].workspace_id).worklog_delete_people_ids()
        return Response(
            [
                {**serialize_worklog(w), "can_delete": deletable is None or w.logged_by_id in deletable}
                for w in worklogs
            ],
            status=status.HTTP_200_OK,
        )

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def post(self, request, slug, project_id, issue_id):
        project = Project.objects.filter(pk=project_id, workspace__slug=slug, archived_at__isnull=True).first()
        if not project:
            return Response({"error": "Project not found."}, status=status.HTTP_404_NOT_FOUND)
        if not project.is_time_tracking_enabled:
            return Response(
                {"error": "Time tracking is turned off for this project."}, status=status.HTTP_400_BAD_REQUEST
            )
        issue = Issue.objects.filter(pk=issue_id, project_id=project_id, workspace__slug=slug).first()
        if not issue:
            return Response({"error": "Work item not found."}, status=status.HTTP_404_NOT_FOUND)

        data, errors = parse_worklog_payload(request.data)
        # how logging the time leaves the task, as when saving the timer: ?status on_hold or completed (the Log work
        # dialog asks for it; other callers may leave it out and the task keeps its status)
        closing = request.data.get("status")
        if closing is not None and closing not in CLOSING_STATUSES:
            errors["status"] = "Pick a status: On Hold or Completed."
        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            worklog = IssueWorkLog.objects.create(project=project, issue=issue, logged_by=request.user, **data)
            touch_task(issue.id, request.user)
            if closing:
                move_to_status(request, issue, closing_state(project, closing))
        worklog = worklog_queryset(slug).get(pk=worklog.pk)
        return Response(
            {**serialize_worklog(worklog), "issue_state_id": str(issue.state_id)}, status=status.HTTP_201_CREATED
        )


class IssueWorkLogDetailEndpoint(BaseAPIView):
    def get_worklog(self, request, slug, project_id, issue_id, pk, action="edit"):
        """Returns (worklog, error_response). Editing: the person who logged it or an admin of the project or the
        workspace. Deleting: can_delete_worklog."""
        worklog = worklog_queryset(slug).filter(project_id=project_id, issue_id=issue_id, pk=pk).first()
        if not worklog:
            return None, Response({"error": "Worklog not found."}, status=status.HTTP_404_NOT_FOUND)
        if action == "delete":
            if not can_delete_worklog(request, worklog):
                return None, Response({"error": DELETE_NOT_ALLOWED}, status=status.HTTP_403_FORBIDDEN)
            return worklog, None
        if worklog.logged_by_id != request.user.id and not is_project_or_workspace_admin(
            request.user, slug, project_id
        ):
            return None, Response(
                {"error": "You can only change time you logged yourself."}, status=status.HTTP_403_FORBIDDEN
            )
        return worklog, None

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def patch(self, request, slug, project_id, issue_id, pk):
        worklog, error = self.get_worklog(request, slug, project_id, issue_id, pk)
        if error:
            return error
        data, errors = parse_worklog_payload(request.data, instance=worklog)
        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)
        for key, value in data.items():
            setattr(worklog, key, value)
        # only the total changed on an entry with times: the end moves with it
        if "duration" in data and "ended_at" not in data and worklog.started_at:
            worklog.ended_at = worklog.started_at + timedelta(minutes=worklog.duration)
        worklog.save()
        touch_task(worklog.issue_id, request.user)
        return Response(serialize_worklog(worklog), status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def delete(self, request, slug, project_id, issue_id, pk):
        worklog, error = self.get_worklog(request, slug, project_id, issue_id, pk, action="delete")
        if error:
            return error
        delete_worklog(request, worklog)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------- workspace worklogs (Settings > Worklogs)


def _uuid_list(value):
    result = []
    for item in (value or "").split(","):
        try:
            result.append(uuid.UUID(item.strip()))
        except ValueError:
            continue
    return result


def filtered_workspace_worklogs(request, slug):
    """Applies ?logged_by=&project=&start=&end= (start / end are ISO datetimes, end exclusive).

    Dates are when the work started; entries without a start time count from when they were logged.
    """
    worklogs = worklog_queryset(slug).annotate(work_at=Coalesce("started_at", "created_at"))
    users = _uuid_list(request.GET.get("logged_by"))
    if users:
        worklogs = worklogs.filter(logged_by_id__in=users)
    projects = _uuid_list(request.GET.get("project"))
    if projects:
        worklogs = worklogs.filter(project_id__in=projects)
    start = parse_datetime(request.GET.get("start") or "")
    if start:
        worklogs = worklogs.filter(work_at__gte=start)
    end = parse_datetime(request.GET.get("end") or "")
    if end:
        worklogs = worklogs.filter(work_at__lt=end)
    return worklogs


class WorkspaceWorkLogEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def get(self, request, slug):
        worklogs = filtered_workspace_worklogs(request, slug)
        try:
            per_page = min(max(int(request.GET.get("per_page", DEFAULT_PAGE_SIZE)), 1), MAX_PAGE_SIZE)
            page = max(int(request.GET.get("page", 1)), 1)
        except ValueError:
            per_page, page = DEFAULT_PAGE_SIZE, 1
        total_count = worklogs.count()
        total_duration = worklogs.aggregate(total=Sum("duration"))["total"] or 0
        offset = (page - 1) * per_page
        return Response(
            {
                "results": [serialize_worklog(w) for w in worklogs[offset : offset + per_page]],
                "total_count": total_count,
                "total_duration": total_duration,
                "page": page,
                "per_page": per_page,
            },
            status=status.HTTP_200_OK,
        )


class WorkspaceWorkLogDownloadEndpoint(BaseAPIView):
    HEADERS = [
        "Timesheet No.",
        "Project",
        "Work item ID",
        "Work item",
        "Logged by",
        "Email",
        "Date",
        "Start time",
        "End time",
        "Time",
        "Duration (minutes)",
        "Hours",
        "Description",
    ]

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def get(self, request, slug):
        # "type", not "format": DRF reserves ?format= for renderer negotiation
        file_format = request.GET.get("type", "csv")
        if file_format not in ("csv", "xlsx"):
            return Response({"error": "Type must be csv or xlsx."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            tz = ZoneInfo(request.user.user_timezone or "UTC")
        except Exception:
            tz = ZoneInfo("UTC")

        def local(value, fmt):
            return value.astimezone(tz).strftime(fmt) if value else ""

        rows = []
        for worklog in filtered_workspace_worklogs(request, slug).select_related("logged_by"):
            rows.append(
                [
                    worklog.timesheet_no,
                    worklog.project.name,
                    f"{worklog.project.identifier}-{worklog.issue.sequence_id}",
                    worklog.issue.name,
                    worklog.logged_by.display_name,
                    worklog.logged_by.email,
                    local(worklog.started_at or worklog.created_at, "%Y-%m-%d"),
                    local(worklog.started_at, "%H:%M"),
                    local(worklog.ended_at, "%H:%M"),
                    format_duration(worklog.duration),
                    worklog.duration,
                    round(worklog.duration / 60, 2),
                    worklog.description,
                ]
            )

        filename = f"{slug}-worklogs-{datetime.now(tz).strftime('%Y%m%d')}"
        if file_format == "xlsx":
            workbook = Workbook()
            sheet = workbook.active
            sheet.title = "Worklogs"
            sheet.append(self.HEADERS)
            for cell in sheet[1]:
                cell.font = Font(bold=True)
            for row in rows:
                sheet.append(sanitize_csv_row(row))
            buffer = io.BytesIO()
            workbook.save(buffer)
            response = HttpResponse(
                buffer.getvalue(),
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
            response["Content-Disposition"] = f'attachment; filename="{filename}.xlsx"'
            return response

        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = f'attachment; filename="{filename}.csv"'
        writer = csv.writer(response)
        writer.writerow(self.HEADERS)
        for row in rows:
            writer.writerow(sanitize_csv_row(row))
        return response


# ---------------------------------------------------------------- start / stop timer


def timer_seconds(timer, now=None):
    """Seconds on the timer: start to stop (or now), less the time it stood stopped before a Discard."""
    end = timer.stopped_at or now or timezone.now()
    return max((end - timer.started_at).total_seconds() - timer.paused_seconds, 0)


def timer_minutes(timer, now=None):
    """The time on the timer in minutes, to the second (6 seconds = 0.1), at least one second: not rounded up."""
    return max(1, round(timer_seconds(timer, now))) / 60


def serialize_timer(timer):
    now = timezone.now()
    return {
        "id": str(timer.id),
        "issue": {"id": str(timer.issue.id), "name": timer.issue.name, "sequence_id": timer.issue.sequence_id},
        "project": {"id": str(timer.project.id), "name": timer.project.name, "identifier": timer.project.identifier},
        "started_at": timer.started_at,
        "stopped_at": timer.stopped_at,
        "is_running": timer.stopped_at is None,
        "elapsed_seconds": int(timer_seconds(timer, now)),
        "paused_seconds": timer.paused_seconds,
        "duration": timer_minutes(timer, now),
        "server_now": now,
    }


def timer_blocker(timer, user):
    """(status, reason) when this timer can't become a worklog any more, else None. It can't run on either."""
    if not ProjectMember.objects.filter(
        member=user,
        project_id=timer.project_id,
        role__in=[ROLE.ADMIN.value, ROLE.MEMBER.value],
        is_active=True,
    ).exists():
        return status.HTTP_403_FORBIDDEN, "You are no longer a member of this project."
    if not Issue.objects.filter(pk=timer.issue_id, project_id=timer.project_id).exists():
        return status.HTTP_400_BAD_REQUEST, "The work item no longer exists."
    if timer_minutes(timer) > MAX_WORKLOG_DURATION:
        return status.HTTP_400_BAD_REQUEST, "The timer ran longer than 999h 59m."
    return None


def current_timer(slug, user):
    return IssueWorkLogTimer.objects.filter(workspace__slug=slug, user=user).select_related("issue", "project").first()


class IssueWorkLogTimerStartEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def post(self, request, slug, project_id, issue_id):
        project = Project.objects.filter(pk=project_id, workspace__slug=slug, archived_at__isnull=True).first()
        if not project:
            return Response({"error": "Project not found."}, status=status.HTTP_404_NOT_FOUND)
        if not project.is_time_tracking_enabled:
            return Response(
                {"error": "Time tracking is turned off for this project."}, status=status.HTTP_400_BAD_REQUEST
            )
        issue = Issue.objects.filter(pk=issue_id, project_id=project_id, workspace__slug=slug).first()
        if not issue:
            return Response({"error": "Work item not found."}, status=status.HTTP_404_NOT_FOUND)

        running = current_timer(slug, request.user)
        if running:
            return Response(
                {
                    "error": "You already have a timer. Stop it before starting a new one.",
                    "timer": serialize_timer(running),
                },
                status=status.HTTP_409_CONFLICT,
            )
        try:
            with transaction.atomic():
                timer = IssueWorkLogTimer.objects.create(
                    project=project, issue=issue, user=request.user, started_at=timezone.now()
                )
                touch_task(issue.id, request.user)
                # work has started on it: the task moves to In Progress (user's request, 3 Dec 2026)
                move_to_status(request, issue, in_progress_state(project))
        except IntegrityError:
            running = current_timer(slug, request.user)
            return Response(
                {
                    "error": "You already have a timer. Stop it before starting a new one.",
                    "timer": serialize_timer(running) if running else None,
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(
            {**serialize_timer(current_timer(slug, request.user) or timer), "issue_state_id": str(issue.state_id)},
            status=status.HTTP_201_CREATED,
        )


class WorkspaceWorkLogTimerEndpoint(BaseAPIView):
    """The signed-in member's own timer."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        timer = current_timer(slug, request.user)
        return Response({"timer": serialize_timer(timer) if timer else None}, status=status.HTTP_200_OK)


class WorkspaceWorkLogTimerStopEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def post(self, request, slug):
        timer = current_timer(slug, request.user)
        if not timer:
            return Response({"error": "No timer is running."}, status=status.HTTP_404_NOT_FOUND)
        if timer.stopped_at is None:
            timer.stopped_at = timezone.now()
            timer.save(update_fields=["stopped_at", "updated_at"])
            touch_task(timer.issue_id, request.user)
        return Response(serialize_timer(timer), status=status.HTTP_200_OK)


class WorkspaceWorkLogTimerResumeEndpoint(BaseAPIView):
    """Discard on the Save time log dialog: takes the Stop back, so the timer runs on from the time it had.

    The time between Stop and Discard doesn't count. A timer that can't be saved any more (see timer_blocker)
    can't run on either, so it's removed without logging time, as Discard did before.
    """

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def post(self, request, slug):
        timer = current_timer(slug, request.user)
        if not timer:
            return Response({"error": "No timer to resume."}, status=status.HTTP_404_NOT_FOUND)
        blocker = timer_blocker(timer, request.user)
        if blocker:
            timer.delete(soft=False)
            touch_task(timer.issue_id, request.user)
            return Response({"timer": None, "reason": blocker[1]}, status=status.HTTP_200_OK)
        if timer.stopped_at is not None:
            stopped_for = (timezone.now() - timer.stopped_at).total_seconds()
            timer.paused_seconds += int(max(stopped_for, 0))
            timer.stopped_at = None
            timer.save(update_fields=["paused_seconds", "stopped_at", "updated_at"])
            touch_task(timer.issue_id, request.user)
        return Response({"timer": serialize_timer(timer), "reason": None}, status=status.HTTP_200_OK)


# How saving a timer's time log leaves the task, as in Workplace's Notes: On Hold or Completed (required)
CLOSING_STATUSES = {"on_hold": "On Hold", "completed": "Completed"}
ON_HOLD_STATE = {"name": "On Hold", "color": "#F97316", "sequence": 40000, "group": "started"}


def closing_state(project, key):
    """The project's status for `key`: its "Completed" (else its first completed status); its "On Hold", added
    (in progress, before Completed) if the project doesn't have one."""
    states = State.objects.filter(project_id=project.id)
    if key == "completed":
        return (
            states.filter(group="completed", name__iexact="Completed").first()
            or states.filter(group="completed").order_by("sequence").first()
        )
    state = states.filter(name__iexact="On Hold").first()
    if state is None:
        state = State.objects.create(project=project, workspace_id=project.workspace_id, **ON_HOLD_STATE)
    return state


def in_progress_state(project):
    """The project's "In Progress" status (else its first in-progress one that isn't On Hold); None if it has none."""
    states = State.objects.filter(project_id=project.id, group="started")
    return (
        states.filter(name__iexact="In Progress").first()
        or states.exclude(name__iexact="On Hold").order_by("sequence").first()
    )


def move_to_status(request, issue, state):
    """Puts the task in `state` and records it as any status change is (activity, notifications, completed date)."""
    if state is None or issue.state_id == state.id:
        return
    previous = issue.state_id
    issue.state = state
    issue.save(update_fields=["state", "updated_at"])
    issue_activity.delay(
        type="issue.activity.updated",
        requested_data=json.dumps({"state_id": str(state.id)}),
        actor_id=str(request.user.id),
        issue_id=str(issue.id),
        project_id=str(issue.project_id),
        current_instance=json.dumps({"state_id": str(previous) if previous else None}),
        epoch=int(timezone.now().timestamp()),
        notification=True,
        origin=base_host(request=request, is_app=True),
    )


class WorkspaceWorkLogTimerSaveEndpoint(BaseAPIView):
    """Turns the (stopped) timer into a worklog. A note describing the work is required, and so is how the task is
    left: ?status on_hold or completed moves it to the project's On Hold or Completed status."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def post(self, request, slug):
        timer = current_timer(slug, request.user)
        if not timer:
            return Response({"error": "No timer to save."}, status=status.HTTP_404_NOT_FOUND)

        description = request.data.get("description")
        if not isinstance(description, str) or not description.strip():
            return Response({"description": "Describe the work you did."}, status=status.HTTP_400_BAD_REQUEST)
        closing = request.data.get("status")
        if closing not in CLOSING_STATUSES:
            return Response({"status": "Pick a status: On Hold or Completed."}, status=status.HTTP_400_BAD_REQUEST)

        if timer.stopped_at is None:
            timer.stopped_at = timezone.now()
        blocker = timer_blocker(timer, request.user)
        if blocker:
            # Discard on the dialog then removes the timer, since it can't run on either
            blocked_status, reason = blocker
            return Response({"error": f"{reason} Discard the timer instead."}, status=blocked_status)
        duration = timer_minutes(timer)

        with transaction.atomic():
            worklog = IssueWorkLog.objects.create(
                project_id=timer.project_id,
                issue_id=timer.issue_id,
                logged_by=request.user,
                duration=duration,
                description=description.strip(),
                started_at=timer.started_at,
                ended_at=timer.stopped_at,
            )
            timer.delete(soft=False)
            touch_task(timer.issue_id, request.user)
            issue = Issue.all_objects.select_related("project").get(pk=timer.issue_id)
            move_to_status(request, issue, closing_state(issue.project, closing))
        return Response(
            {**serialize_worklog(worklog_queryset(slug).get(pk=worklog.pk)), "issue_state_id": str(issue.state_id)},
            status=status.HTTP_201_CREATED,
        )


__all__ = [
    "IssueWorkLogEndpoint",
    "IssueWorkLogDetailEndpoint",
    "IssueWorkLogTimerStartEndpoint",
    "WorkspaceWorkLogEndpoint",
    "WorkspaceWorkLogDownloadEndpoint",
    "WorkspaceWorkLogTimerEndpoint",
    "WorkspaceWorkLogTimerResumeEndpoint",
    "WorkspaceWorkLogTimerSaveEndpoint",
    "WorkspaceWorkLogTimerStopEndpoint",
    "format_duration",
]
