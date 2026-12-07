# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Time Sheet › Actions › Import: time entries from a CSV or Excel file (user's request, 4 Dec 2026).

The file is the Time Sheet's own export, or Workplace's Time Sheet export, or any sheet with a header row naming at
least: the day ("Date Start"), when the work started and ended ("Time Start", "Time End"), the Project Task ("Task ID"
such as PRO12-34, or "Project Task" / "Related To" with its name and optionally "Project"), and a note
("Description"). Optional: "Date End" (the same day without it), "Duration" / "Hours" (the whole span without them,
never more), whose time it is ("Email" or "Submitted For"; the person importing without them) and "Timesheet No."
(kept when it isn't in use, so a Workplace entry keeps its TIME-BILLING number).

Each row is checked by the rules of Log time (plane.app.views.worklog.base.parse_worklog_payload): the end after the
start and not in the future, a note, the time no longer than the span. Every entry is a normal time entry, so the
task's Worklogs, the Time Sheet, Reports and Attendance all count it as soon as it's saved.

Whose time someone may import: their own, always; HR and workspace admins anyone's; Project Managers their team's
(the people whose time they may delete, plane.utils.rbac.AccessProfile.worklog_delete_people_ids). The person must
be a member of the task's project, as for Log time.
"""

# Python imports
import re
from datetime import datetime, time, timedelta

# Django imports
from django.db import transaction

# Module imports
from plane.db.models import (
    MAX_WORKLOG_DURATION,
    HoursType,
    Issue,
    IssueWorkLog,
    ProjectMember,
    WorkspaceMember,
)
from plane.db.models.worklog import TIMESHEET_NO_PREFIX, TimesheetNumberCounter
from plane.utils.holidays import parse_date, read_rows

MAX_IMPORT_BYTES = 5 * 1024 * 1024
MAX_IMPORT_ROWS = 2000

# header names, best first (lower case, spaces collapsed)
HEADERS = {
    "number": ("timesheet no.", "timesheet no", "timesheet number", "time control no.", "time control no", "tc code"),
    "date_start": ("date start", "start date", "date"),
    "date_end": ("date end", "end date"),
    "time_start": ("time start", "start time", "from"),
    "time_end": ("time end", "end time", "to"),
    "duration": ("duration", "time spent", "time logged"),
    "hours": ("hours", "total hours", "total hour"),
    "task_id": ("task id", "task number", "task no.", "task no", "work item id", "project task no."),
    "task": ("project task", "project task name", "task", "task name", "related to"),
    "project": ("project", "project name"),
    "person": ("submitted for", "person", "user", "employee", "logged by", "assigned to"),
    "email": ("email", "e-mail", "email id", "user email"),
    "hours_type": ("hours type", "hours_type", "type of hours"),
    "description": ("description", "note", "notes", "work done", "comment", "comments"),
}

CLOCK_FORMATS = ("%I:%M %p", "%I:%M:%S %p", "%I %p", "%H:%M", "%H:%M:%S", "%H.%M")
TASK_ID = re.compile(r"^\s*([A-Za-z0-9]+)\s*-\s*(\d+)\s*$")


class TimesheetFileError(ValueError):
    """The file can't be used at all. args: (what went wrong and why, what to do), both for the person."""

    @property
    def message(self):
        return self.args[0]

    @property
    def hint(self):
        return self.args[1] if len(self.args) > 1 else ""


def _text(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return re.sub(r"\s+", " ", str(value)).strip()


def parse_clock(value):
    """A time of day from a cell ("03:26 PM", "15:26", an Excel time) or None."""
    if isinstance(value, datetime):
        return value.time().replace(microsecond=0)
    if isinstance(value, time):
        return value.replace(microsecond=0)
    if isinstance(value, timedelta):
        seconds = int(value.total_seconds())
        return time(seconds // 3600 % 24, seconds // 60 % 60, seconds % 60) if 0 <= seconds < 86400 else None
    if isinstance(value, (int, float)) and 0 <= value < 1:
        # an Excel time stored as a fraction of a day
        seconds = round(value * 86400)
        return time(seconds // 3600 % 24, seconds // 60 % 60, seconds % 60)
    text = re.sub(r"(\d)\s*([AP]M)$", r"\1 \2", _text(value).upper())
    if not text:
        return None
    for pattern in CLOCK_FORMATS:
        try:
            return datetime.strptime(text, pattern).time()
        except ValueError:
            continue
    return None


def parse_hours_type(value):
    """HoursType value from a cell ("Regular Hours", "Extra", "OT", ...): regular when empty, None when unknown."""
    text = _text(value).lower()
    if not text or text in ("regular", "regular hours", "normal", "normal hours"):
        return HoursType.REGULAR
    if text in ("extra", "extra hours", "overtime", "over time", "ot"):
        return HoursType.EXTRA
    return None


def parse_minutes(value, hours=False):
    """Whole minutes from a Duration cell ("1h 30m", "1:30", "90", an Excel time) or an Hours cell (1.5), or None
    when it can't be read. Empty: 0."""
    if value is None or _text(value) == "":
        return 0
    if isinstance(value, timedelta):
        return int(value.total_seconds() // 60)
    if isinstance(value, time):
        return value.hour * 60 + value.minute
    if isinstance(value, (int, float)):
        return int(round(value * 60)) if hours else int(value)
    text = _text(value).lower()
    try:
        number = float(text)
        return int(round(number * 60)) if hours else int(number)
    except ValueError:
        pass
    match = re.fullmatch(r"(\d+):(\d{1,2})(?::(\d{1,2}))?", text)
    if match:
        return int(match.group(1)) * 60 + int(match.group(2))
    parts = re.findall(r"(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|seconds)\b", text)
    if not parts or re.sub(r"[\d.\s]|h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|seconds", "", text):
        return None
    minutes = 0.0
    for amount, unit in parts:
        amount = float(amount)
        minutes += amount * 60 if unit.startswith("h") else amount / 60 if unit.startswith("s") else amount
    return int(minutes)


REQUIRED = {
    "date_start": "Date Start",
    "time_start": "Time Start",
    "time_end": "Time End",
    "description": "Description",
}


def _columns(row):
    cells = [_text(cell).lower().rstrip(":") for cell in row]
    columns, taken = {}, set()
    for field, names in HEADERS.items():
        for name in names:
            column = next((i for i, cell in enumerate(cells) if cell == name and i not in taken), None)
            if column is not None:
                columns[field] = column
                taken.add(column)
                break
    return columns


def _missing(columns):
    missing = [label for field, label in REQUIRED.items() if field not in columns]
    if "task_id" not in columns and "task" not in columns:
        missing.append("Task ID (or Project Task)")
    return missing


def _find_header(rows):
    """(header row index, {field: column}) from the first rows: the first with every required column. Raises
    TimesheetFileError naming the missing columns when none has them all."""
    best = None
    for index, row in enumerate(rows[:10]):
        columns = _columns(row)
        if not _missing(columns):
            return index, columns
        if columns and (best is None or len(columns) > len(best[1])):
            best = (row, columns)
    if best is None:
        found = next((row for row in rows[:10] if any(_text(cell) for cell in row)), [])
        heading = ", ".join(f'"{_text(cell)}"' for cell in found if _text(cell))[:300]
        raise TimesheetFileError(
            "The file has no header row we recognise"
            + (f" (its first row is {heading})" if heading else " (it looks empty)")
            + ". The first row must name the columns.",
            "Download the template, or export your Time Sheet, and use its column names.",
        )
    missing = ", ".join(f'"{name}"' for name in _missing(best[1]))
    raise TimesheetFileError(
        f"The header row is missing the column{'s' if ',' in missing else ''} {missing}, which every time entry needs.",
        "Add the column with that name (the template shows them all), then import the file again.",
    )


def read_timesheet_file(upload):
    """[(row number, {field: cell value})] from the file. Raises TimesheetFileError when it can't be used."""
    name = getattr(upload, "name", "") or "the file"
    extension = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if extension not in ("csv", "xlsx"):
        raise TimesheetFileError(
            f'"{name}" is a {"." + extension if extension else "file without an extension"}, and only .csv and .xlsx '
            "files can be imported.",
            "In Excel or LibreOffice, use Save As and pick .xlsx (Excel 2007-365) or .csv, then import that file.",
        )
    try:
        rows = read_rows(upload, max_bytes=MAX_IMPORT_BYTES)
    except ValueError as error:
        text = str(error)
        if "too big" in text:
            raise TimesheetFileError(
                f"The file is larger than {MAX_IMPORT_BYTES // (1024 * 1024)} MB, the most one import can take.",
                "Split the entries into smaller files and import them one by one.",
            )
        raise TimesheetFileError(
            f"The file couldn't be opened. It may be damaged, password-protected, or not really a .{extension} file.",
            "Open it in Excel or LibreOffice and save it again as .xlsx or .csv, then import that file.",
        )
    header_index, columns = _find_header(rows)
    records = []
    for number, row in enumerate(rows[header_index + 1 :], start=header_index + 2):
        values = {field: (row[column] if column < len(row) else None) for field, column in columns.items()}
        texts = [_text(value) for value in row]
        if not any(texts):
            continue
        # the export's last line: "Total", the time added up
        if next(t for t in texts if t).lower() == "total" and not _text(values.get("date_start")):
            continue
        if len(records) >= MAX_IMPORT_ROWS:
            raise TimesheetFileError(
                f"The file has more than {MAX_IMPORT_ROWS} entries, the most one import can take.",
                "Split the entries into smaller files and import them one by one.",
            )
        records.append((number, values))
    if not records:
        raise TimesheetFileError(
            "The file has a header row but no time entries under it (the rows below it are empty).",
            "Add one row per time entry under the header, then import the file again.",
        )
    return records


def _person_name(user):
    return f"{user.first_name or ''} {user.last_name or ''}".strip() or user.display_name


class TimesheetImport:
    """Checks the rows of a file for `user` in workspace `workspace` (times in `tz`), and saves the good ones.

    `allowed_people`: whose time `user` may import (None = anyone in the workspace). `project_id`: only that
    project's tasks (a project's own Time Sheet)."""

    def __init__(self, user, workspace, tz, allowed_people, project_id=None):
        self.user, self.workspace, self.tz = user, workspace, tz
        self.allowed_people = allowed_people
        self.project_id = project_id
        members = WorkspaceMember.objects.filter(workspace=workspace, is_active=True, member__is_bot=False)
        self.people = {m.member_id: m.member for m in members.select_related("member")}
        self.by_email = {u.email.lower(): u for u in self.people.values() if u.email}
        self.by_name = {}
        for person in self.people.values():
            for name in {_person_name(person).lower(), (person.display_name or "").lower()} - {""}:
                self.by_name.setdefault(name, set()).add(person.id)
        self._tasks = {}
        self._members = {}

    # ------------------------------------------------------------ lookups

    def _tasks_qs(self):
        tasks = Issue.issue_objects.filter(
            workspace=self.workspace,
            project__is_ticket_project=False,
            project__archived_at__isnull=True,
            project__deleted_at__isnull=True,
        ).select_related("project")
        return tasks.filter(project_id=self.project_id) if self.project_id else tasks

    def find_task(self, values):
        """(task, problem): problem is (what went wrong and why, what to do)."""
        task_id = _text(values.get("task_id"))
        name = _text(values.get("task"))
        project = _text(values.get("project"))
        key = (task_id.upper(), name.lower(), project.lower())
        if key in self._tasks:
            return self._tasks[key]
        result = (
            None,
            (
                "The row doesn't say which Project Task the time is for: its Task ID and Project Task cells are empty.",
                "Fill in the Task ID (such as PRO12-34, shown at the top of the task) or the task's exact name.",
            ),
        )
        match = TASK_ID.match(task_id)
        if task_id and not match:
            result = (
                None,
                (
                    f'Task ID "{task_id}" isn\'t written as a Task ID, so no task can be found with it.',
                    "Write it as the project's code, a dash and the task's number, such as PRO12-34.",
                ),
            )
        elif match:
            task = (
                self._tasks_qs()
                .filter(project__identifier__iexact=match.group(1), sequence_id=int(match.group(2)))
                .first()
            )
            if task:
                result = (task, None)
            elif (
                self.project_id
                and self._all_tasks()
                .filter(project__identifier__iexact=match.group(1), sequence_id=int(match.group(2)))
                .exists()
            ):
                result = (
                    None,
                    (
                        f"{task_id.upper()} belongs to another project, and this is the project's own Time Sheet, "
                        "which takes only its own tasks.",
                        "Import this row from Time Sheet in the sidebar (all projects), or remove it from the file.",
                    ),
                )
            else:
                result = (
                    None,
                    (
                        f"There's no Project Task {task_id.upper()} you can log time on. It may not exist, have been "
                        "deleted, be in an archived project, or be a task you don't have access to.",
                        "Open the task in Variance and copy its Task ID from there.",
                    ),
                )
        elif name:
            tasks = self._tasks_qs().filter(name__iexact=name)
            if project:
                tasks = tasks.filter(project__name__iexact=project)
            found = list(tasks[:2])
            if len(found) == 1:
                result = (found[0], None)
            elif found:
                where = f' in "{project}"' if project else ""
                result = (
                    None,
                    (
                        f'More than one Project Task is named "{name}"{where}, so it isn\'t clear which one is meant.',
                        "Add the Task ID (such as PRO12-34)" + ("." if project else ", or the Project's name."),
                    ),
                )
            else:
                where = f' in project "{project}"' if project else (" in this project" if self.project_id else "")
                result = (
                    None,
                    (
                        f'No Project Task named "{name}"{where} was found among the tasks you can log time on. The '
                        "name must match exactly (spelling, dashes, spaces).",
                        "Check the name against the task in Variance, or use its Task ID (such as PRO12-34) instead.",
                    ),
                )
        self._tasks[key] = result
        return result

    def _all_tasks(self):
        return Issue.issue_objects.filter(workspace=self.workspace)

    def find_person(self, values):
        """(user, problem): the Email, else the Submitted For name, else the person importing."""
        email = _text(values.get("email")).lower()
        name = _text(values.get("person"))
        if email:
            person = self.by_email.get(email)
            if not person:
                return None, (
                    f"No active member of this workspace has the email {email}. They may have left, been "
                    "suspended, or the email may be misspelt.",
                    "Correct the Email, or clear it to import the time as your own.",
                )
        elif name:
            ids = self.by_name.get(name.lower(), set())
            if not ids:
                return None, (
                    f'No active member of this workspace is named "{name}" (Submitted For).',
                    "Check the spelling, or add an Email column with the person's email.",
                )
            if len(ids) > 1:
                return None, (
                    f'More than one person is named "{name}", so it isn\'t clear whose time this is.',
                    "Add an Email column with the person's email.",
                )
            person = self.people[next(iter(ids))]
        else:
            person = self.user
        if person.id != self.user.id and self.allowed_people is not None and person.id not in self.allowed_people:
            return None, (
                f"This is {_person_name(person)}'s time, and you may import only your own. HR, workspace admins and "
                "a person's Project Manager can import other people's time.",
                "Remove the row, or ask HR or their Project Manager to import it.",
            )
        return person, None

    def is_project_member(self, person_id, project_id):
        key = (person_id, project_id)
        if key not in self._members:
            self._members[key] = ProjectMember.objects.filter(
                member_id=person_id, project_id=project_id, is_active=True
            ).exists()
        return self._members[key]

    def _moment(self, day, clock):
        return datetime.combine(day, clock, tzinfo=self.tz)

    def _when(self, moment):
        return moment.astimezone(self.tz).strftime("%d-%m-%Y %I:%M %p")

    # ------------------------------------------------------------ checking

    def _times_problem(self, errors, payload, started_at, ended_at):
        """(what, why) for parse_worklog_payload's first error, with the row's own values."""
        from plane.app.views.worklog.base import format_duration, span_minutes

        if "description" in errors:
            return (
                "The Description is empty. Every time entry needs a note about the work done, as when logging "
                "time by hand.",
                "Write a short note in the Description cell.",
            )
        if "ended_at" in errors:
            if ended_at <= started_at:
                return (
                    f"The work ends ({self._when(ended_at)}) before or when it starts ({self._when(started_at)}), so "
                    "there's no time between them to log.",
                    "Check Time Start and Time End. For work past midnight, set Date End to the next day.",
                )
            return (
                f"The work ends on {self._when(ended_at)}, which hasn't happened yet (it's now "
                f"{self._when(datetime.now(self.tz))}). Only time already worked can be logged.",
                "Change the date or times to today or earlier, or import this row after the work is done.",
            )
        message = errors.get("duration", next(iter(errors.values())))
        if "duration" in errors and payload.get("duration"):
            span = span_minutes(started_at, ended_at)
            if payload["duration"] > span:
                return (
                    f"The Duration ({format_duration(payload['duration'])}) is longer than the "
                    f"{format_duration(span)} between Time Start and Time End.",
                    "Make the Duration the same or shorter (breaks can make it shorter), or fix the times.",
                )
        if "duration" in errors and "999h" in message:
            return (
                "The entry is longer than 999h 59m, the most a single time entry can hold.",
                "Split it into several rows, or check the dates and times.",
            )
        if "duration" in errors:
            return (
                "The time to log is under one minute. Time logged by hand (and imported) is in whole minutes.",
                "Make Time End at least a minute after Time Start, or set a Duration of 1m or more.",
            )
        return (message, "Check the row's dates and times.")

    def check(self, records):
        """[{row, status: ready | duplicate | error, message, hint, ...}] for the file's rows, and the entries to
        create (IssueWorkLog objects not saved yet, with `row`). `message` says what went wrong and why; `hint`
        what to do about it."""
        from plane.app.views.worklog.base import format_duration, parse_worklog_payload

        rows, entries, seen = [], [], {}
        numbers = [_text(v.get("number")) for _, v in records if _text(v.get("number"))]
        used_numbers = set(
            IssueWorkLog.all_objects.filter(timesheet_no__in=numbers).values_list("timesheet_no", flat=True)
        )
        for number, values in records:
            row = {"row": number, "status": "error", "message": "", "hint": ""}
            rows.append(row)
            day = parse_date(values.get("date_start"))
            end_day = parse_date(values.get("date_end")) if _text(values.get("date_end")) else day
            start = parse_clock(values.get("time_start"))
            end = parse_clock(values.get("time_end"))
            task, task_problem = self.find_task(values)
            person, person_problem = self.find_person(values)
            if task:
                row["task"] = f"{task.project.identifier}-{task.sequence_id} {task.name}"
                row["project"] = task.project.name
            if person:
                row["person"] = _person_name(person)
            if day:
                row["date"] = day.isoformat()

            # an entry already in the Time Sheet (an export imported again) is skipped before anything else is
            # checked: its times may not pass as written, e.g. a few seconds' timer entry exported as 12:00 PM to
            # 12:00 PM (user's report, 4 Dec 2026)
            timesheet_no = _text(values.get("number"))
            if timesheet_no and timesheet_no in used_numbers:
                row.update(
                    status="duplicate",
                    message=f"{timesheet_no} is already in the Time Sheet, so it's skipped. Nothing to do.",
                )
                continue

            def cell(field):
                return _text(values.get(field))

            problem = None
            if day is None:
                problem = (
                    f'Date Start "{cell("date_start")}" can\'t be read as a date.'
                    if cell("date_start")
                    else "Date Start is empty, so it isn't known which day the work was done.",
                    "Write the day as 01-12-2026 or 2026-12-01 (day first).",
                )
            elif end_day is None:
                problem = (
                    f'Date End "{cell("date_end")}" can\'t be read as a date.',
                    "Write it as 01-12-2026 or 2026-12-01, or leave it empty for the same day as Date Start.",
                )
            elif start is None:
                problem = (
                    f'Time Start "{cell("time_start")}" can\'t be read as a time of day.'
                    if cell("time_start")
                    else "Time Start is empty, so it isn't known when the work started.",
                    "Write it as 10:30 AM or 10:30.",
                )
            elif end is None:
                problem = (
                    f'Time End "{cell("time_end")}" can\'t be read as a time of day.'
                    if cell("time_end")
                    else "Time End is empty, so it isn't known when the work finished.",
                    "Write it as 06:30 PM or 18:30.",
                )
            else:
                problem = task_problem or person_problem
            if problem is None and not task.project.is_time_tracking_enabled:
                problem = (
                    f"Time tracking is turned off in the project {task.project.name}, so no time can be logged on "
                    "its tasks.",
                    "Ask a project admin to turn on time tracking in the project's settings, then import again.",
                )
            if problem is None and not self.is_project_member(person.id, task.project_id):
                problem = (
                    f"{_person_name(person)} isn't a member of the project {task.project.name}. Only its members "
                    "can log time on its tasks.",
                    "Ask the project's admin to add them to the project, then import again.",
                )
            if problem:
                row["message"], row["hint"] = problem
                continue

            started_at, ended_at = self._moment(day, start), self._moment(end_day, end)
            row["start"], row["end"] = started_at.isoformat(), ended_at.isoformat()
            note = values.get("description")
            payload = {
                "started_at": started_at.isoformat(),
                "ended_at": ended_at.isoformat(),
                # the note keeps its own line breaks
                "description": note.strip() if isinstance(note, str) else _text(note),
            }
            # Hours Type: Regular Hours when empty
            hours_type = parse_hours_type(values.get("hours_type"))
            if hours_type is None:
                row["message"] = f'Hours Type "{cell("hours_type")}" isn\'t one we know.'
                row["hint"] = "Write Regular Hours or Extra Hours, or leave it empty for Regular Hours."
                continue
            payload["hours_type"] = hours_type
            minutes = None
            for field, in_hours in (("duration", False), ("hours", True)):
                if cell(field):
                    minutes = parse_minutes(values.get(field), hours=in_hours)
                    if minutes is None:
                        row["message"] = f'{field.title()} "{cell(field)}" can\'t be read as an amount of time.'
                        row["hint"] = (
                            "Write it as 1h 30m, 90m or 1:30"
                            + (", or as hours such as 1.5" if in_hours else "")
                            + ". Or leave it empty to log the whole time between start and end."
                        )
                    break
            if row["message"]:
                continue
            if minutes:
                payload["duration"] = minutes
            data, errors = parse_worklog_payload(payload)
            if not errors and data["duration"] > MAX_WORKLOG_DURATION:
                errors = {"duration": "A single entry can't be longer than 999h 59m."}
            if errors:
                row["message"], row["hint"] = self._times_problem(errors, payload, started_at, ended_at)
                continue
            row["duration"] = format_duration(data["duration"])

            same = (person.id, task.id, started_at, ended_at)
            if same in seen:
                row["message"] = (
                    f"Row {seen[same]} has the same entry (same person, task, start and end), so it would be logged "
                    "twice."
                )
                row["hint"] = "Remove one of the two rows."
                continue
            existing = (
                IssueWorkLog.objects.filter(
                    logged_by_id=person.id, issue_id=task.id, started_at=started_at, ended_at=ended_at
                )
                .values_list("timesheet_no", flat=True)
                .first()
            )
            if existing is not None:
                already = f" as {existing}" if existing else ""
                row.update(
                    status="duplicate",
                    message=f"The same entry (person, task, start and end) is already in the Time Sheet{already}, "
                    "so it's skipped. Nothing to do.",
                )
                continue
            seen[same] = number
            row.update(status="ready", message="")
            entry = IssueWorkLog(
                workspace_id=self.workspace.id,
                project_id=task.project_id,
                issue_id=task.id,
                logged_by_id=person.id,
                created_by_id=self.user.id,
                updated_by_id=self.user.id,
                **data,
            )
            # a Workplace number not in use stays the entry's number
            if timesheet_no and re.fullmatch(rf"{re.escape(TIMESHEET_NO_PREFIX)}\d{{1,15}}", timesheet_no):
                entry.timesheet_no = timesheet_no
                used_numbers.add(timesheet_no)
            entry.row = number
            entries.append(entry)
        return rows, entries

    # ------------------------------------------------------------ saving

    def save(self, entries):
        """Saves the entries (all or none), numbers each new one, and touches their tasks."""
        from plane.app.views.worklog.base import touch_task

        kept = [int(e.timesheet_no[len(TIMESHEET_NO_PREFIX) :]) for e in entries if e.timesheet_no]
        with transaction.atomic():
            if kept:
                # past the kept Workplace numbers first, so a new entry never gets one of them
                counter, _ = TimesheetNumberCounter.objects.select_for_update().get_or_create(pk=1)
                if max(kept) > counter.last_number:
                    counter.last_number = max(kept)
                    counter.save(update_fields=["last_number"])
            for entry in entries:
                entry.save()
            for issue_id in {e.issue_id for e in entries}:
                touch_task(issue_id, self.user)
        return entries
