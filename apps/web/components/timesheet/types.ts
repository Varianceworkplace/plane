/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TWorklogReportEntry } from "@/components/worklog-reports/types";
import type { TWorklogUser } from "@/components/worklogs/types";

/** GET timesheet/: the time entries of the person picked (or everyone the viewer may see), newest first. */
export type TTimesheet = {
  results: TWorklogReportEntry[];
  total_count: number;
  /** minutes */
  total_duration: number;
  page: number;
  per_page: number;
  /** the person shown: an id, or "all" */
  person: string;
  /** whom the viewer may see: themselves first */
  people: TWorklogUser[];
  can_view_others: boolean;
};

/** GET timesheet/<id>/: one entry, its date in the browser's timezone. */
export type TTimesheetEntry = TWorklogReportEntry & {
  /** may edit it: their own time, or an admin of the project or the workspace */
  can_manage?: boolean;
  /** may delete it: HR, Project Managers (their team's time) and workspace admins */
  can_delete?: boolean;
};

export type TTimesheetQuery = {
  /** a person's id, "all", or empty for the signed-in person */
  person?: string;
  project?: string;
  /** YYYY-MM-DD, both inclusive */
  from_date?: string;
  to_date?: string;
  search?: string;
  page?: number;
  per_page?: number;
};

/** One row of an imported file, as the server checked it (POST timesheet/import/). */
export type TTimesheetImportRow = {
  /** the file's row number */
  row: number;
  /** ready: will be imported; duplicate: already in the Time Sheet; error: can't be; imported: saved */
  status: "ready" | "duplicate" | "error" | "imported";
  /** what went wrong and why (a problem), or why it's skipped (already there); empty when ready */
  message: string;
  /** what to do about the problem */
  hint?: string;
  task?: string;
  project?: string;
  person?: string;
  /** YYYY-MM-DD */
  date?: string;
  /** ISO datetimes */
  start?: string;
  end?: string;
  duration?: string;
  timesheet_no?: string;
};

export type TTimesheetImportResult = {
  rows: TTimesheetImportRow[];
  counts: { ready: number; duplicate: number; error: number };
  created?: number;
  message?: string;
  /** the import couldn't go ahead: what went wrong and why */
  error?: string;
  /** and what to do about it */
  hint?: string;
};
