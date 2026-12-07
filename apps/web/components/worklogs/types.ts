/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TWorklogUser = {
  id: string;
  display_name: string;
  first_name: string;
  last_name: string;
  avatar_url: string | null;
};

/** Hours Type of a time entry (user's request, 4 Dec 2026) */
export type THoursType = "regular" | "extra";

export const HOURS_TYPE_OPTIONS: { key: THoursType; label: string }[] = [
  { key: "regular", label: "Regular Hours" },
  { key: "extra", label: "Extra Hours" },
];

/** "Regular Hours" / "Extra Hours"; entries without one are Regular Hours */
export const hoursTypeLabel = (value: THoursType | undefined) =>
  HOURS_TYPE_OPTIONS.find((option) => option.key === (value ?? "regular"))?.label ?? "Regular Hours";

export type TWorklog = {
  id: string;
  /** "Timesheet No." (TIME-BILLING-336717), given when the entry is created */
  timesheet_no: string;
  /** minutes */
  duration: number;
  description: string;
  /** Workplace's Hours Type: Regular Hours or Extra Hours */
  hours_type?: THoursType;
  logged_by: TWorklogUser;
  issue: { id: string; name: string; sequence_id: number };
  project: { id: string; name: string; identifier: string };
  /** set for entries recorded with the start / stop timer */
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
  /** may the signed-in person delete it (HR, Project Managers for their team's time, workspace admins); sent with
   * a task's worklogs */
  can_delete?: boolean;
};

/** The signed-in member's start / stop timer (one per workspace). */
export type TWorklogTimer = {
  id: string;
  issue: { id: string; name: string; sequence_id: number };
  project: { id: string; name: string; identifier: string };
  started_at: string;
  /** set once Stop is pressed; the timer then waits for its note */
  stopped_at: string | null;
  is_running: boolean;
  /** time on the timer, less any time it stood stopped before a Discard */
  elapsed_seconds: number;
  /** time it stood stopped before a Discard; it never counts */
  paused_seconds: number;
  /** minutes that will be logged */
  duration: number;
  server_now: string;
  /** on start: the task's status after it (moved to In Progress) */
  issue_state_id?: string;
};

/** A project the signed-in person is working on (GET my-active-projects/), in the sidebar's order. */
export type TMyActiveProject = {
  project_id: string;
  /** their ongoing tasks in it */
  open_tasks: number;
  /** their timer is on a task of it */
  has_timer: boolean;
  last_logged_at: string | null;
};

/** Expected vs worked time on a work item. Minutes throughout. */
export type TWorkItemTimeEstimate = {
  /** null until someone sets it */
  expected_duration: number | null;
  worked_duration: number;
  worklog_count: number;
  /** minutes past the expected time, 0 while within it */
  over_by: number;
  /** why the work went past the expected time */
  overdue_reason: string;
};

export type TWorkItemTimeEstimatePayload = {
  /** null clears the estimate */
  expected_duration?: number | null;
  overdue_reason?: string;
};

export type TWorklogPayload = {
  duration?: number;
  description?: string;
  /** ISO datetimes: when the work started and finished */
  started_at?: string;
  ended_at?: string;
  /** a new entry: how logging it leaves the task (its On Hold or Completed status), as when saving the timer */
  status?: "on_hold" | "completed";
  hours_type?: THoursType;
};
