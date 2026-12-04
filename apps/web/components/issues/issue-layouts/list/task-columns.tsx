/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { differenceInCalendarDays, format } from "date-fns";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { TIssue } from "@plane/types";
import { cn, getDate } from "@plane/utils";
// components
import { formatWorklogDuration, useRowTimeEstimate } from "@/components/worklogs/helpers";
// hooks
import { useProject } from "@/hooks/store/use-project";

/**
 * Project Tasks (the list across projects): the row's values sit in fixed columns under headings — Time spent, Status,
 * Priority, Due, Assigned to, Timer — so every value lines up and says what it is (user's request, 3 Dec 2026).
 * The header row and the rows share these widths.
 */
export const TASK_COLUMN = {
  // left side: the task's name (its number under it) and its project, the same widths on every row
  name: "w-[clamp(160px,22vw,480px)] min-w-0 shrink pr-3",
  project:
    "w-[clamp(90px,9vw,260px)] min-w-0 shrink-0 truncate border-l border-subtle pl-3 min-[1600px]:w-[clamp(100px,13vw,260px)]",
  time: "w-[140px]",
  status: "w-[120px]",
  // Priority makes way for the task name on smaller screens
  priority: "hidden w-[96px] min-[1500px]:flex",
  // no dropdown arrow on the date: the date itself is the button
  due: "w-[118px] [&_button_svg]:hidden",
  // faces only below 1400px wide, names from there up
  assignee: "w-[44px] min-[1400px]:w-[170px] max-[1399px]:[&_.truncate]:hidden",
  timer: "w-[136px] justify-end",
  actions: "w-6 justify-center",
} as const;

const cell = "flex min-w-0 flex-shrink-0 items-center";

/** "Task" and "Project" over the left side of the rows: past the sub-task arrow's room, as the rows are. */
export function TaskColumnsLeftHeader({ withProject = true }: { withProject?: boolean }) {
  const heading = "truncate text-caption-md-semibold text-tertiary";
  return (
    <div className="flex min-w-0 flex-1 items-center gap-0.5">
      <span className="size-4 flex-shrink-0" />
      <div className="relative flex min-w-0 flex-1 items-center">
        <div className={withProject ? TASK_COLUMN.name : "min-w-0 flex-1 pr-3"}>
          <span className={heading}>Task</span>
        </div>
        {withProject && (
          <div className={cn(TASK_COLUMN.project, "border-transparent")}>
            <span className={heading}>Project</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function TaskColumnsHeader() {
  const heading = "truncate text-caption-md-semibold text-tertiary";
  return (
    <div className="flex flex-shrink-0 items-center gap-2">
      <div className={cn(cell, TASK_COLUMN.time)}>
        <span className={heading} title="Time worked of the expected time">
          Time spent
        </span>
      </div>
      <div className={cn(cell, TASK_COLUMN.status)}>
        <span className={heading}>Status</span>
      </div>
      <div className={cn(cell, TASK_COLUMN.priority)}>
        <span className={heading}>Priority</span>
      </div>
      <div className={cn(cell, TASK_COLUMN.due)}>
        <span className={heading}>Due</span>
      </div>
      <div className={cn(cell, TASK_COLUMN.assignee)}>
        <span className={heading}>Assigned to</span>
      </div>
      <div className={cn(cell, TASK_COLUMN.timer)}>
        <span className={heading}>Timer</span>
      </div>
      <div className={cn(cell, TASK_COLUMN.actions)} />
    </div>
  );
}

/** "1h 42m of 24h" over a bar: green, amber from 80% of the expected time, red with "Over by …" once over. */
export const TaskTimeCell = observer(function TaskTimeCell(props: { issue: TIssue }) {
  const { issue } = props;
  const { workspaceSlug: routeSlug } = useParams();
  const workspaceSlug = typeof routeSlug === "string" ? routeSlug : "";
  const { getProjectById } = useProject();
  const projectId = issue.project_id ?? "";
  const enabled = !!(projectId && getProjectById(projectId)?.is_time_tracking_enabled);
  const estimate = useRowTimeEstimate(workspaceSlug, issue.id, enabled);

  const worked = estimate?.worked_duration ?? 0;
  const expected = estimate?.expected_duration ?? 0;
  const overBy = expected ? Math.max(worked - expected, 0) : 0;
  const share = expected ? (worked / expected) * 100 : 0;

  let body;
  if (!enabled) body = <span className="text-body-xs-regular text-placeholder">—</span>;
  else if (!estimate) body = <span className="h-3 w-20 animate-pulse rounded-sm bg-layer-3" />;
  else if (!expected)
    body = (
      <span className="flex flex-col gap-0.5">
        <span className="text-body-xs-regular text-primary">
          {worked ? <span className="font-semibold">{formatWorklogDuration(worked)}</span> : "—"}
        </span>
        <span className="text-caption-sm-regular text-placeholder">No estimate yet</span>
      </span>
    );
  else
    body = (
      <span className="flex w-full flex-col gap-1">
        <span
          className={cn(
            "truncate text-body-xs-regular tabular-nums",
            overBy ? "text-danger-primary" : "text-secondary"
          )}
        >
          <span className={cn("font-semibold", overBy ? "text-danger-primary" : "text-primary")}>
            {formatWorklogDuration(worked)}
          </span>{" "}
          of {formatWorklogDuration(expected)}
        </span>
        <span className="relative block h-1 w-[110px] overflow-hidden rounded-full bg-layer-3">
          <span
            className={cn(
              "absolute inset-y-0 left-0 rounded-full",
              overBy ? "bg-danger-primary" : share >= 80 ? "bg-warning-primary" : "bg-success-primary"
            )}
            style={{ width: `${Math.min(share, 100)}%` }}
          />
        </span>
        {overBy > 0 && (
          <span className="text-caption-sm-regular text-danger-primary">Over by {formatWorklogDuration(overBy)}</span>
        )}
      </span>
    );

  return (
    <div className={cn(cell, TASK_COLUMN.time)}>
      {enabled && estimate ? (
        <Tooltip
          label={
            expected
              ? `Worked ${formatWorklogDuration(worked)} of ${formatWorklogDuration(expected)} expected`
              : `Worked ${formatWorklogDuration(worked)} · no expected time set`
          }
        >
          {body}
        </Tooltip>
      ) : (
        body
      )}
    </div>
  );
});

/** "dd MMM" this year, "dd MMM yyyy" otherwise — for the Due column's trigger. */
export const dueFormatToken = (date: string | null | undefined) => {
  const parsed = getDate(date);
  return parsed && parsed.getFullYear() !== new Date().getFullYear() ? "'Due' dd MMM yyyy" : "'Due' dd MMM";
};

/** Past its due date and still open (not completed or cancelled). */
export const isTaskOverdue = (date: string | null | undefined, stateGroup: string | undefined) => {
  const parsed = getDate(date);
  if (!parsed || stateGroup === "completed" || stateGroup === "cancelled") return false;
  return differenceInCalendarDays(parsed, new Date()) < 0;
};

/** Hover text on the Due column: the whole date range. */
export const dueTooltip = (start: string | null | undefined, due: string | null | undefined) => {
  const from = getDate(start);
  const to = getDate(due);
  if (!to) return "No due date";
  return from ? `${format(from, "dd MMM yyyy")} → ${format(to, "dd MMM yyyy")}` : `Due ${format(to, "dd MMM yyyy")}`;
};
