# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Time Sheet › Actions › Import (plane.app.views.worklog.timesheet.TimesheetImportEndpoint).

* a preview (dry_run) checks every row and saves nothing; importing saves the rows that pass, as normal time
  entries with a Timesheet No., so the Time Sheet and Reports show them;
* rows are checked by Log time's rules, and a task, person or time that can't be read says which and why;
* an entry already there (its Timesheet No., or the same person, task and times) is skipped, so importing an
  export again adds nothing; a Workplace number not in use is kept and never handed out again;
* whose time: one's own; a PM their team's; HR anyone's. Not someone else's otherwise.
"""

import csv
import io
from datetime import datetime, time
from zoneinfo import ZoneInfo

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from openpyxl import Workbook
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import IssueWorkLog
from plane.db.models.worklog import TimesheetNumberCounter
from plane.tests.unit.utils.test_rbac_engine import org  # noqa: F401  (the example workspace fixture)
from plane.utils.rbac import sync_project_access

TZ = "Asia/Kolkata"
HEADER = ["Date Start", "Date End", "Time Start", "Time End", "Task ID", "Project Task", "Email", "Description"]


@pytest.fixture
def setup(org):  # noqa: F811
    org["workspace"].is_rbac_enabled = True
    org["workspace"].save(update_fields=["is_rbac_enabled"])
    for key in ("a", "b", "shared"):
        org["projects"][key].is_time_tracking_enabled = True
        org["projects"][key].save(update_fields=["is_time_tracking_enabled"])
    sync_project_access(org["workspace"].id)
    clients = {}
    for name, user in org["people"].items():
        client = APIClient()
        client.force_authenticate(user=user)
        clients[name] = client
    return {**org, "clients": clients}


def _task_id(setup, key):
    issue = setup["issues"][key]
    return f"{issue.project.identifier}-{issue.sequence_id}"


def _csv(rows, header=HEADER):
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(header)
    writer.writerows(rows)
    return SimpleUploadedFile("time.csv", out.getvalue().encode(), content_type="text/csv")


def _import(setup, who, upload, dry_run=False, **extra):
    return setup["clients"][who].post(
        f"/api/workspaces/{setup['workspace'].slug}/timesheet/import/?tz={TZ}",
        {"file": upload, "dry_run": "true" if dry_run else "false", **extra},
        format="multipart",
    )


def _statuses(response):
    return [(row["row"], row["status"]) for row in response.json()["rows"]]


@pytest.mark.contract
class TestImport:
    def test_preview_then_import_own_time(self, setup):
        rows = [
            ["01-12-2026", "", "10:00 AM", "11:30 AM", _task_id(setup, "shared_a1"), "", "", "Built the report"],
            # by the task's name, 24-hour times, ISO date
            ["2026-12-02", "2026-12-02", "14:00", "15:15", "", "Beta - A1", "", "Fixed the import"],
        ]
        preview = _import(setup, "a1", _csv(rows), dry_run=True)
        assert preview.status_code == status.HTTP_200_OK, preview.content
        assert preview.json()["counts"] == {"ready": 2, "duplicate": 0, "error": 0}
        assert preview.json()["rows"][1]["task"].endswith("Beta - A1")
        assert IssueWorkLog.objects.count() == 0

        response = _import(setup, "a1", _csv(rows))
        assert response.status_code == status.HTTP_201_CREATED, response.content
        assert response.json()["created"] == 2
        entries = {w.issue_id: w for w in IssueWorkLog.objects.all()}
        first = entries[setup["issues"]["shared_a1"].id]
        assert first.logged_by == setup["people"]["a1"]
        assert first.duration == 90
        assert first.started_at == datetime(2026, 12, 1, 10, 0, tzinfo=ZoneInfo(TZ))
        assert first.timesheet_no.startswith("TIME-BILLING-")
        assert first.description == "Built the report"
        assert entries[setup["issues"]["b_a1"].id].duration == 75

        # the Time Sheet lists them, with their total
        sheet = setup["clients"]["a1"].get(f"/api/workspaces/{setup['workspace'].slug}/timesheet/", {"tz": TZ})
        assert sheet.json()["total_count"] == 2
        assert sheet.json()["total_duration"] == 165

        # the same file again adds nothing
        again = _import(setup, "a1", _csv(rows), dry_run=True)
        assert again.json()["counts"] == {"ready": 0, "duplicate": 2, "error": 0}

    def test_rows_with_problems_are_explained_and_skipped(self, setup):
        task = _task_id(setup, "shared_a1")
        rows = [
            ["01-12-2026", "", "10:00 AM", "11:00 AM", task, "", "", "Good row"],
            ["01-12-2026", "", "11:00 AM", "10:00 AM", task, "", "", "End before start"],
            ["01-12-2026", "", "10:00 AM", "11:00 AM", task, "", "", ""],
            ["31-12-2099", "", "10:00 AM", "11:00 AM", task, "", "", "Future"],
            ["01-12-2026", "", "late", "11:00 AM", task, "", "", "Bad time"],
            ["01-12-2026", "", "10:00 AM", "11:00 AM", "SHARED-999", "", "", "No such task"],
            ["01-12-2026", "", "10:00 AM", "11:00 AM", "", "Nothing like it", "", "No such name"],
            ["01-12-2026", "", "10:00 AM", "11:00 AM", task, "", "", "Good row"],
        ]
        response = _import(setup, "a1", _csv(rows))
        assert response.status_code == status.HTTP_201_CREATED, response.content
        body = response.json()
        assert body["created"] == 1
        assert body["counts"] == {"ready": 1, "duplicate": 0, "error": 7}
        messages = {row["row"]: row["message"] for row in body["rows"]}
        assert messages[3].startswith("The work ends (01-12-2026 10:00 AM) before or when it starts")
        assert messages[4].startswith("The Description is empty")
        assert "hasn't happened yet" in messages[5]
        assert messages[6].startswith('Time Start "late"')
        assert "no Project Task SHARED-999" in messages[7]
        assert 'No Project Task named "Nothing like it"' in messages[8]
        assert messages[9].startswith("Row 2 has the same entry")
        # every problem says what to do about it
        assert all(row["hint"] for row in body["rows"] if row["status"] == "error")

    def test_task_outside_time_tracking_or_membership(self, setup):
        setup["projects"]["b"].is_time_tracking_enabled = False
        setup["projects"]["b"].save(update_fields=["is_time_tracking_enabled"])
        rows = [["01-12-2026", "", "10:00 AM", "11:00 AM", _task_id(setup, "b_a1"), "", "", "Work"]]
        response = _import(setup, "a1", _csv(rows), dry_run=True)
        assert response.json()["rows"][0]["message"].startswith("Time tracking is turned off in the project Beta")

    def test_whose_time(self, setup):
        b1 = setup["people"]["b1"].email
        rows = [["01-12-2026", "", "10:00 AM", "11:00 AM", _task_id(setup, "b_b1"), "", b1, "B1's work"]]
        # on a task A1 can see (a task they can't see is simply not found)
        shared = [["01-12-2026", "", "10:00 AM", "11:00 AM", _task_id(setup, "shared_a1"), "", b1, "B1's work"]]
        refused = _import(setup, "a1", _csv(shared), dry_run=True)
        assert refused.json()["rows"][0]["status"] == "error"
        assert "you may import only your own" in refused.json()["rows"][0]["message"]
        # B1's PM and HR may
        assert _import(setup, "pm_b", _csv(rows), dry_run=True).json()["counts"]["ready"] == 1
        response = _import(setup, "hr", _csv(rows))
        assert response.status_code == status.HTTP_201_CREATED, response.content
        assert IssueWorkLog.objects.get().logged_by == setup["people"]["b1"]

    def test_nothing_to_import(self, setup):
        rows = [["01-12-2026", "", "10:00 AM", "11:00 AM", "NOPE-1", "", "", "Work"]]
        response = _import(setup, "a1", _csv(rows))
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert IssueWorkLog.objects.count() == 0

    def test_file_without_the_columns(self, setup):
        response = _import(setup, "a1", _csv([["x"]], header=["Something"]))
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "header row" in response.json()["error"]

    def test_excel_with_duration_and_a_workplace_number(self, setup):
        TimesheetNumberCounter.objects.update_or_create(pk=1, defaults={"last_number": 100})
        workbook = Workbook()
        sheet = workbook.active
        sheet.append(["Timesheet No.", "Date Start", "Time Start", "Time End", "Duration", "Task ID", "Description"])
        task = _task_id(setup, "shared_a1")
        sheet.append(["TIME-BILLING-500", datetime(2026, 12, 1), time(10, 0), time(12, 0), "1h 30m", task, "Kept no."])
        sheet.append(["", datetime(2026, 12, 2), time(10, 0), time(11, 0), "", task, "New no."])
        buffer = io.BytesIO()
        workbook.save(buffer)
        upload = SimpleUploadedFile("time.xlsx", buffer.getvalue())
        response = _import(setup, "a1", upload)
        assert response.status_code == status.HTTP_201_CREATED, response.content
        kept = IssueWorkLog.objects.get(description="Kept no.")
        assert kept.timesheet_no == "TIME-BILLING-500"
        assert kept.duration == 90
        # a new number comes after the kept one
        assert IssueWorkLog.objects.get(description="New no.").timesheet_no == "TIME-BILLING-501"

    def test_project_time_sheet_takes_only_its_tasks(self, setup):
        rows = [["01-12-2026", "", "10:00 AM", "11:00 AM", _task_id(setup, "b_a1"), "", "", "Work"]]
        response = _import(setup, "a1", _csv(rows), dry_run=True, project=str(setup["projects"]["shared"].id))
        assert "belongs to another project" in response.json()["rows"][0]["message"]

    def test_an_export_imports_as_duplicates(self, setup):
        rows = [["01-12-2026", "", "10:00 AM", "11:00 AM", _task_id(setup, "shared_a1"), "", "", "Work"]]
        _import(setup, "a1", _csv(rows))
        export = setup["clients"]["a1"].get(
            f"/api/workspaces/{setup['workspace'].slug}/timesheet/download/", {"tz": TZ, "type": "csv"}
        )
        upload = SimpleUploadedFile("export.csv", export.content, content_type="text/csv")
        response = _import(setup, "a1", upload, dry_run=True)
        assert response.status_code == status.HTTP_200_OK, response.content
        # the export's "Total" line isn't an entry
        assert response.json()["counts"] == {"ready": 0, "duplicate": 1, "error": 0}

    def test_a_short_timer_entry_exported_again_is_already_there(self, setup):
        """A 3-second timer entry exports as 12:00 PM to 12:00 PM; importing the export skips it by its number."""
        issue = setup["issues"]["shared_a1"]
        start = datetime(2026, 12, 4, 12, 0, 10, tzinfo=ZoneInfo(TZ))
        entry = IssueWorkLog.objects.create(
            workspace=setup["workspace"],
            project=issue.project,
            issue=issue,
            logged_by=setup["people"]["a1"],
            duration=0.05,
            started_at=start,
            ended_at=start.replace(second=13),
            description="no need right now",
        )
        header = ["Timesheet No.", "Date Start", "Date End", "Time Start", "Time End", "Duration", "Task ID"]
        rows = [
            [entry.timesheet_no, "2026-12-04", "2026-12-04", "12:00 PM", "12:00 PM", "3s", _task_id(setup, "shared_a1")]
        ]
        response = _import(setup, "a1", _csv(rows, header=header + ["Description"]), dry_run=True)
        assert response.json()["counts"] == {"ready": 0, "duplicate": 1, "error": 0}

    def test_file_problems_say_what_and_how(self, setup):
        no_note = _csv(
            [["01-12-2026", "10:00 AM", "11:00 AM", "X-1"]], header=["Date Start", "Time Start", "Time End", "Task ID"]
        )
        response = _import(setup, "a1", no_note, dry_run=True)
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert (
            response.json()["error"]
            == 'The header row is missing the column "Description", which every time entry needs.'
        )
        assert response.json()["hint"]
        pdf = SimpleUploadedFile("time.pdf", b"%PDF-1.4", content_type="application/pdf")
        response = _import(setup, "a1", pdf, dry_run=True)
        assert response.json()["error"].startswith('"time.pdf" is a .pdf')
        assert "Save As" in response.json()["hint"]


@pytest.mark.contract
class TestHoursType:
    """The Hours Type column (user's request, 4 Dec 2026): exported, and read back on import."""

    def test_import_reads_it_and_export_writes_it(self, setup):
        header = ["Date Start", "Time Start", "Time End", "Task ID", "Hours Type", "Description"]
        task = _task_id(setup, "shared_a1")
        rows = [
            ["01-12-2026", "10:00 AM", "11:00 AM", task, "Extra Hours", "Release night"],
            ["01-12-2026", "11:00 AM", "12:00 PM", task, "", "Daily work"],
            ["01-12-2026", "12:00 PM", "01:00 PM", task, "Night", "Unknown type"],
        ]
        response = _import(setup, "a1", _csv(rows, header=header))
        assert response.status_code == status.HTTP_201_CREATED, response.content
        assert IssueWorkLog.objects.get(description="Release night").hours_type == "extra"
        assert IssueWorkLog.objects.get(description="Daily work").hours_type == "regular"
        problem = next(row for row in response.json()["rows"] if row["row"] == 4)
        assert problem["message"].startswith('Hours Type "Night"')

        export = setup["clients"]["a1"].get(
            f"/api/workspaces/{setup['workspace'].slug}/timesheet/download/", {"tz": TZ, "type": "csv"}
        )
        table = list(csv.reader(io.StringIO(export.content.decode())))
        column = table[0].index("Hours Type")
        assert sorted(row[column] for row in table[1:-1]) == ["Extra Hours", "Regular Hours"]
