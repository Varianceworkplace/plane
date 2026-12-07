/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import useSWR, { useSWRConfig } from "swr";
// plane imports
import { Avatar } from "@makeplane/propel/components/avatar";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import {
  CalendarOutline,
  ClockOutline,
  DeleteOutline,
  DueDateOutline,
  EditOutline,
  HashOutline,
  HistoryOutline,
  HourglassOutline,
  InfoOutline,
  ProjectsOutline,
  StartDateOutline,
  StateOutline,
  TextOutline,
  TimeTrackingOutline,
  UserCircleOutline,
  WorkItemsOutline,
} from "@makeplane/propel/icons";
import { calculateTimeAgo, cn, getFileURL, renderFormattedDate, renderFormattedTime } from "@plane/utils";
// components
import { SidebarPropertyListItem } from "@/components/common/layout/sidebar/property-list-item";
import { formatWorklogDuration, refreshWorkItemTime } from "@/components/worklogs/helpers";
import { DeleteWorklogModal, LogWorkModal } from "@/components/worklogs/log-work-modal";
import { hoursTypeLabel } from "@/components/worklogs/types";
import type { TWorklogUser } from "@/components/worklogs/types";
// hooks
import { useAppRouter } from "@/hooks/use-app-router";
// services
import { TimesheetService } from "@/services/timesheet.service";
// local imports
import { timesheetListHref } from "./list-location";
import type { TTimesheetEntry } from "./types";

const timesheetService = new TimesheetService();

const DATE = "dd-MM-yyyy";
const EMPTY = <span className="text-placeholder">—</span>;

/** The SWR key of an entry, shared with the Time Sheet header (its breadcrumb shows the Timesheet No.). */
export const timesheetEntryKey = (workspaceSlug: string, entryId: string) => [
  "TIMESHEET_ENTRY",
  workspaceSlug,
  entryId,
];

export const useTimesheetEntry = (workspaceSlug: string, entryId: string | undefined) =>
  useSWR(
    workspaceSlug && entryId ? timesheetEntryKey(workspaceSlug, entryId) : null,
    () => timesheetService.retrieve(workspaceSlug, entryId as string),
    { revalidateOnFocus: false }
  );

const personName = (user: TWorklogUser) =>
  `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim() || user.display_name;

/** "27-11-2026 10:30 AM" */
const dateTime = (value: string | null | undefined) =>
  value ? `${renderFormattedDate(value, DATE) ?? ""} ${renderFormattedTime(value, "12-hour")}`.trim() : null;

/** The description with its web addresses as links (Workplace's "GIT merge request: https://…" among them). */
function DescriptionText(props: { text: string }) {
  // each piece keyed by where it starts in the text (the empty ones around a link left out)
  let at = 0;
  const pieces = props.text
    .split(/(https?:\/\/[^\s]+)/g)
    .map((part) => {
      const piece = { part, at };
      at += part.length;
      return piece;
    })
    .filter((piece) => piece.part);
  return (
    <span className="break-words whitespace-pre-wrap">
      {pieces.map(({ part, at: key }) =>
        /^https?:\/\//.test(part) ? (
          <a
            key={key}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent-primary hover:underline"
          >
            {part}
          </a>
        ) : (
          <span key={key}>{part}</span>
        )
      )}
    </span>
  );
}

/** A section of the page, as on a ticket or a work item: a titled box. */
function Card(props: { icon: React.FC<{ className?: string }>; title: string; children: ReactNode }) {
  const { icon: CardIcon, title, children } = props;
  return (
    <section className="rounded-lg border-[0.5px] border-subtle">
      <div className="flex items-center gap-2 border-b-[0.5px] border-subtle px-4 py-2.5">
        <CardIcon className="size-4 text-tertiary" />
        <h3 className="text-body-sm-medium text-primary">{title}</h3>
      </div>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

/** One figure of the time logged: what, how much, and a line under it. */
function TimeFigure(props: { icon: React.FC<{ className?: string }>; label: string; value: string; note: string }) {
  const { icon: FigureIcon, label, value, note } = props;
  return (
    <div className="flex min-w-0 flex-col gap-1 border-t-[0.5px] border-subtle px-4 py-3 first:border-t-0 sm:border-t-0 sm:border-l-[0.5px] sm:first:border-l-0">
      <span className="flex items-center gap-1.5 text-caption-md-regular text-tertiary">
        <FigureIcon className="size-3.5 shrink-0" />
        {label}
      </span>
      <span className="truncate text-h5-medium text-primary tabular-nums">{value}</span>
      <span className="truncate text-caption-md-regular text-tertiary">{note}</span>
    </div>
  );
}

const CHIP =
  "inline-flex h-6 max-w-full items-center gap-1.5 rounded-sm border-[0.5px] border-strong px-2 text-caption-md-regular text-secondary";

/** A property's value as text, lined up with its label. */
function Value(props: { children: ReactNode }) {
  return (
    <span className="min-w-0 py-1.5 text-body-xs-regular break-words text-primary">{props.children ?? EMPTY}</span>
  );
}

/**
 * One time entry laid out as Plane lays out a work item: the entry and what it was spent on, the time and the
 * description on the left; every field of it (Workplace's detail view) as Properties on the right, under it on a
 * phone.
 */
function EntryView(props: { workspaceSlug: string; entry: TTimesheetEntry; actions?: ReactNode }) {
  const { workspaceSlug, entry, actions } = props;
  const taskId = `${entry.project.identifier}-${entry.issue.sequence_id}`;
  const taskHref = `/${workspaceSlug}/browse/${taskId}/`;
  const projectHref = `/${workspaceSlug}/projects/${entry.project.id}/issues/`;
  const dateStart = entry.work_date ? renderFormattedDate(entry.work_date, DATE) : null;
  // entries logged without times are on their one day, as in the export
  const dateEnd = entry.ended_at ? renderFormattedDate(entry.ended_at, DATE) : dateStart;
  const timeStart = entry.started_at ? renderFormattedTime(entry.started_at, "12-hour") : null;
  const timeEnd = entry.ended_at ? renderFormattedTime(entry.ended_at, "12-hour") : null;
  const minutes = Math.round(entry.duration);
  const hours = (entry.duration / 60).toFixed(2);
  const duration = formatWorklogDuration(entry.duration);
  const logger = personName(entry.logged_by);

  const status = entry.state ? (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: entry.state.color }} />
      {entry.state.name}
    </span>
  ) : null;

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto md:flex-row md:overflow-hidden">
      {/* main content */}
      <div className="min-w-0 flex-1 md:overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[900px] flex-col gap-6 px-page-x py-6 md:px-9">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 text-caption-md-regular text-tertiary">
                  <span className="inline-flex items-center gap-1 rounded-sm bg-layer-1 px-1.5 py-0.5 text-caption-md-medium text-secondary">
                    <TimeTrackingOutline className="size-3" />
                    Time entry
                  </span>
                  <span>
                    Logged by <span className="text-secondary">{logger}</span>{" "}
                    <span title={dateTime(entry.created_at) ?? undefined}>{calculateTimeAgo(entry.created_at)}</span>
                  </span>
                </div>
                <h2 className="text-h4-medium break-words text-primary">{entry.timesheet_no || "Time entry"}</h2>
              </div>
              {actions}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={projectHref}
                className={cn(CHIP, "hover:bg-layer-transparent-hover")}
                title="Open the project"
              >
                <ProjectsOutline className="size-3.5 shrink-0" />
                <span className="truncate">{entry.project.name}</span>
              </Link>
              <Link href={taskHref} className={cn(CHIP, "hover:bg-layer-transparent-hover")} title={entry.issue.name}>
                <WorkItemsOutline className="size-3.5 shrink-0" />
                <span className="shrink-0 tabular-nums">{taskId}</span>
                <span className="truncate text-primary">{entry.issue.name}</span>
              </Link>
              {status && <span className={CHIP}>{status}</span>}
            </div>
          </div>

          <section className="grid grid-cols-1 overflow-hidden rounded-lg border-[0.5px] border-subtle sm:grid-cols-3">
            <TimeFigure
              icon={TimeTrackingOutline}
              label="Time logged"
              value={duration}
              note={`${hours} hours · ${minutes} minutes`}
            />
            <TimeFigure
              icon={CalendarOutline}
              label="Date"
              value={dateStart ?? "—"}
              note={dateEnd && dateEnd !== dateStart ? `to ${dateEnd}` : "One day"}
            />
            <TimeFigure
              icon={ClockOutline}
              label="Time"
              value={timeStart && timeEnd ? `${timeStart} – ${timeEnd}` : "—"}
              note={timeStart ? "Start – end" : "Logged without times"}
            />
          </section>

          <Card icon={TextOutline} title="Description">
            {entry.description ? (
              <p className="text-body-sm-regular text-primary">
                <DescriptionText text={entry.description} />
              </p>
            ) : (
              <p className="text-body-xs-regular text-placeholder">No description</p>
            )}
          </Card>
        </div>
      </div>

      {/* every field of the entry, as Workplace's detail view has them */}
      <aside className="w-full shrink-0 border-t-[0.5px] border-subtle md:w-[340px] md:overflow-y-auto md:border-t-0 md:border-l-[0.5px]">
        <div className="px-6 py-5">
          <h5 className="text-body-xs-medium text-primary">Properties</h5>
          <div className="mt-4 space-y-1">
            <SidebarPropertyListItem icon={HashOutline} label="Timesheet No.">
              <Value>{entry.timesheet_no || null}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={ProjectsOutline} label="Project name">
              <Value>
                <Link href={projectHref} className="text-accent-primary hover:underline">
                  {entry.project.name}
                </Link>
              </Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={WorkItemsOutline} label="Project task">
              <Value>
                <Link href={taskHref} className="text-accent-primary hover:underline" title={entry.issue.name}>
                  <span className="text-tertiary tabular-nums">{taskId}</span> {entry.issue.name}
                </Link>
              </Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={StateOutline} label="Task status">
              <Value>{status}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={StartDateOutline} label="Date start">
              <Value>{dateStart}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={DueDateOutline} label="Date end">
              <Value>{dateEnd}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={ClockOutline} label="Time start">
              <Value>{timeStart}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={ClockOutline} label="Time end">
              <Value>{timeEnd}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={TimeTrackingOutline} label="Total time">
              <Value>{duration}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={HourglassOutline} label="Total hours">
              <Value>{hours}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={HourglassOutline} label="Total minutes">
              <Value>{String(minutes)}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={TimeTrackingOutline} label="Hours type">
              <Value>{hoursTypeLabel(entry.hours_type)}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={UserCircleOutline} label="Submitted for">
              <Value>
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Avatar
                    size="xs"
                    alt={entry.logged_by.display_name}
                    fallback={entry.logged_by.display_name?.[0]?.toUpperCase()}
                    src={getFileURL(entry.logged_by.avatar_url ?? "")}
                  />
                  <span className="truncate">{logger}</span>
                </span>
              </Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={CalendarOutline} label="Created time">
              <Value>{dateTime(entry.created_at)}</Value>
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={HistoryOutline} label="Modified time">
              <Value>{dateTime(entry.updated_at)}</Value>
            </SidebarPropertyListItem>
          </div>
        </div>
      </aside>
    </div>
  );
}

/** Time Sheet › an entry: every detail of one time entry, laid out as Workplace's detail view. */
export function TimesheetEntryDetail(props: { workspaceSlug: string; entryId: string }) {
  const { workspaceSlug, entryId } = props;
  const { data: entry, error, mutate } = useTimesheetEntry(workspaceSlug, entryId);
  const { mutate: mutateAll } = useSWRConfig();
  const router = useAppRouter();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // the Time Sheet lists, and the task's time (its worklogs, totals, list row), which show the same entry
  const refreshEverywhere = (issueId: string) => {
    void mutateAll((key) => typeof key === "string" && key.startsWith(`TIMESHEET_${workspaceSlug}_`));
    void refreshWorkItemTime(mutateAll, issueId);
  };

  if (error)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <InfoOutline className="size-10 text-placeholder" />
        <p className="text-body-sm-medium text-secondary">
          This time entry doesn&apos;t exist or you can&apos;t see it.
        </p>
        <Link href={timesheetListHref(workspaceSlug)}>
          <Button stretch="auto" variant="secondary" size="md" label="Back to Time Sheet" />
        </Link>
      </div>
    );
  if (!entry)
    return (
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-3 px-page-x py-6" aria-busy="true">
        <div className="h-7 w-56 animate-pulse rounded-sm bg-layer-1" />
        <div className="h-4 w-72 animate-pulse rounded-sm bg-layer-1" />
        <div className="h-72 animate-pulse rounded-lg bg-layer-1" />
      </div>
    );

  // the same Edit and Delete as the task's Worklogs tab: one record, so the task, the Time Sheet and Reports all follow.
  // Edit: their own time or an admin's; Delete: HR, Project Managers (their team's time) and workspace admins only
  const canEdit = !!entry.can_manage;
  const canDelete = !!entry.can_delete;
  const actions =
    canEdit || canDelete ? (
      <div className="flex shrink-0 items-center gap-2">
        {canEdit && (
          <Button
            stretch="auto"
            variant="secondary"
            size="md"
            label="Edit"
            icon={<Icon icon={EditOutline} />}
            onClick={() => setEditing(true)}
          />
        )}
        {canDelete && (
          <Button
            stretch="auto"
            variant="danger-outline"
            size="md"
            label="Delete"
            icon={<Icon icon={DeleteOutline} />}
            onClick={() => setDeleting(true)}
          />
        )}
      </div>
    ) : null;

  return (
    <>
      <EntryView workspaceSlug={workspaceSlug} entry={entry} actions={actions} />
      {canEdit && (
        <LogWorkModal
          open={editing}
          workspaceSlug={workspaceSlug}
          projectId={entry.project.id}
          issueId={entry.issue.id}
          worklog={entry}
          onClose={(saved) => {
            setEditing(false);
            if (!saved) return;
            void mutate();
            refreshEverywhere(entry.issue.id);
          }}
        />
      )}
      {canDelete && (
        // through the Time Sheet (workspace level): HR deletes time in projects they aren't a member of
        <DeleteWorklogModal
          open={deleting}
          workspaceSlug={workspaceSlug}
          projectId={entry.project.id}
          issueId={entry.issue.id}
          worklog={entry}
          removeEntry={(item) => timesheetService.remove(workspaceSlug, item.id)}
          onClose={(deleted) => {
            setDeleting(false);
            if (!deleted) return;
            refreshEverywhere(entry.issue.id);
            router.push(timesheetListHref(workspaceSlug));
          }}
        />
      )}
    </>
  );
}
