/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
// plane imports
import { Avatar } from "@makeplane/propel/components/avatar";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { ChevronLeftOutline, ChevronRightOutline } from "@makeplane/propel/icons";
import { cn, getFileURL, renderFormattedDate, renderFormattedTime } from "@plane/utils";
// components
import { timesheetEntryHref } from "@/components/timesheet/list-location";
// local imports
import { formatWorklogDuration, getPersonFullName } from "./helpers";
import type { TWorklog } from "./types";

/** entries per page (more than this: Previous / Next under the table) */
const PER_PAGE = 20;

type TTaskTimesheetProps = {
  workspaceSlug: string;
  /** the task's time entries */
  worklogs: TWorklog[] | undefined;
  /** the signed-in person: their own entries open in Time Sheet */
  currentUserId: string | undefined;
};

/** the day the work was done: when its timer started, else when it was logged */
const workedAt = (worklog: TWorklog) => worklog.started_at ?? worklog.created_at;

/**
 * An entry's description under its row: as written (line breaks and spacing kept, long paths wrapped inside the
 * table), in a box of its own; long notes fold after four lines with Show more.
 */
function EntryDescription(props: { text: string }) {
  const { text } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element && !expanded) setOverflows(element.scrollHeight > element.clientHeight + 1);
  }, [text, expanded]);

  if (!text) return <span className="text-placeholder italic">No description</span>;
  return (
    <div className="rounded-md border-[0.5px] border-subtle bg-layer-1 px-3.5 py-2.5">
      <div
        ref={ref}
        className={cn(
          "leading-[1.4rem] [overflow-wrap:anywhere] whitespace-pre-wrap text-secondary",
          !expanded && "line-clamp-4"
        )}
      >
        {text}
      </div>
      {(overflows || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="mt-1.5 text-body-xs-medium text-accent-primary hover:underline"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

/**
 * A project task's Timesheet tab: every time entry of the task as rows of the Time Sheet (Timesheet No., date, times,
 * hours, who, and the description under it), 20 to a page, with the total of all of them. A person's own entries
 * open in Time Sheet.
 */
export function TaskTimesheet(props: TTaskTimesheetProps) {
  const { workspaceSlug, worklogs, currentUserId } = props;
  const [page, setPage] = useState(1);

  if (!worklogs) return <div className="h-24 w-full animate-pulse rounded-md bg-layer-1" />;
  if (!worklogs.length)
    return <p className="py-6 text-center text-body-xs-regular text-tertiary">No timesheet entries yet</p>;

  // the latest work first, by when it was done (then by when it was logged); user's request, 3 Dec 2026
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a copy, not the SWR data
  const entries = [...worklogs].sort(
    (a, b) =>
      new Date(workedAt(b)).getTime() - new Date(workedAt(a)).getTime() ||
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const total = worklogs.reduce((sum, worklog) => sum + (worklog.duration ?? 0), 0);
  const pages = Math.ceil(entries.length / PER_PAGE);
  // an entry deleted on the last page can leave it empty
  const currentPage = Math.min(page, pages);
  const first = (currentPage - 1) * PER_PAGE;
  const pageEntries = entries.slice(first, first + PER_PAGE);

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border-[0.5px] border-subtle">
        <table className="w-full min-w-[640px] table-fixed text-left">
          <colgroup>
            <col className="w-[24%]" />
            <col className="w-[16%]" />
            <col className="w-[14%]" />
            <col className="w-[14%]" />
            <col className="w-[10%]" />
            <col />
          </colgroup>
          <thead className="bg-layer-1">
            <tr className="text-body-xs-medium whitespace-nowrap text-secondary">
              <th className="px-3 py-2.5 font-medium">Timesheet No.</th>
              <th className="px-3 py-2.5 font-medium">Date</th>
              <th className="px-3 py-2.5 font-medium">Time start</th>
              <th className="px-3 py-2.5 font-medium">Time end</th>
              <th className="px-3 py-2.5 font-medium">Hours</th>
              <th className="px-3 py-2.5 font-medium">Submitted for</th>
            </tr>
          </thead>
          <tbody>
            {pageEntries.map((worklog) => {
              const name = getPersonFullName(worklog.logged_by);
              return (
                <Fragment key={worklog.id}>
                  <tr className="border-t-[0.5px] border-subtle text-body-xs-regular text-primary">
                    <td className="truncate px-3 pt-3.5 pb-2 whitespace-nowrap" title={worklog.timesheet_no}>
                      {worklog.logged_by.id === currentUserId ? (
                        <Link
                          href={timesheetEntryHref(workspaceSlug, worklog.id)}
                          className="text-accent-primary hover:underline"
                        >
                          {worklog.timesheet_no || "Open entry"}
                        </Link>
                      ) : (
                        worklog.timesheet_no || "—"
                      )}
                    </td>
                    <td className="px-3 pt-3.5 pb-2 whitespace-nowrap">
                      {renderFormattedDate(workedAt(worklog)) ?? "—"}
                    </td>
                    <td className="px-3 pt-3.5 pb-2 whitespace-nowrap text-secondary">
                      {worklog.started_at ? renderFormattedTime(worklog.started_at, "12-hour") : "—"}
                    </td>
                    <td className="px-3 pt-3.5 pb-2 whitespace-nowrap text-secondary">
                      {worklog.ended_at ? renderFormattedTime(worklog.ended_at, "12-hour") : "—"}
                    </td>
                    <td className="px-3 pt-3.5 pb-2 whitespace-nowrap">
                      {formatWorklogDuration(worklog.duration)}
                      {/* Extra Hours stand out; regular time is most entries */}
                      {worklog.hours_type === "extra" && (
                        <span className="ml-1.5 rounded-sm bg-warning-subtle px-1 py-0.5 text-caption-sm-medium text-warning-primary">
                          Extra
                        </span>
                      )}
                    </td>
                    <td className="px-3 pt-3.5 pb-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <Avatar
                          size="xs"
                          alt={name}
                          fallback={name?.[0]?.toUpperCase()}
                          src={getFileURL(worklog.logged_by.avatar_url ?? "")}
                        />
                        <span className="truncate" title={name}>
                          {name}
                        </span>
                      </span>
                    </td>
                  </tr>
                  {/* the entry's description under it, across the row */}
                  <tr className="text-body-xs-regular">
                    <td colSpan={6} className="px-3 pt-0 pb-4">
                      <EntryDescription text={worklog.description?.trim() ?? ""} />
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-[0.5px] border-subtle bg-layer-1 text-body-xs-medium text-primary">
              <td className="px-3 py-2.5" colSpan={4}>
                {worklogs.length} {worklogs.length === 1 ? "entry" : "entries"}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">{formatWorklogDuration(total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-body-xs-regular text-secondary">
          <span>
            {first + 1}–{first + pageEntries.length} of {entries.length}
          </span>
          <IconButton
            variant="ghost"
            size="sm"
            icon={<Icon icon={ChevronLeftOutline} />}
            aria-label="Previous page"
            disabled={currentPage <= 1}
            onClick={() => setPage(currentPage - 1)}
          />
          <IconButton
            variant="ghost"
            size="sm"
            icon={<Icon icon={ChevronRightOutline} />}
            aria-label="Next page"
            disabled={currentPage >= pages}
            onClick={() => setPage(currentPage + 1)}
          />
        </div>
      )}
    </div>
  );
}
