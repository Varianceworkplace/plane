/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { ChevronLeftOutline, ChevronRightOutline } from "@makeplane/propel/icons";
import { EIssuesStoreType } from "@plane/types";
import { cn } from "@plane/utils";
// hooks
import { useIssues } from "@/hooks/store/use-issues";

/** Projects › Project Tasks: tasks per page (user's request, 3 Dec 2026). */
export const PROJECT_TASKS_PAGE_SIZE = 20;

/** 1 … 4 5 6 … 43: the first, the last, and two either side of the current one (pages count from 0). */
const pageList = (current: number, total: number): (number | "gap")[] => {
  const pages: (number | "gap")[] = [];
  for (let page = 0; page < total; page++) {
    if (page === 0 || page === total - 1 || Math.abs(page - current) <= 2) pages.push(page);
    else if (pages[pages.length - 1] !== "gap") pages.push("gap");
  }
  return pages;
};

/** "Showing 21–40 of 857" and ‹ 1 2 3 … 43 › under the list; hidden while everything fits on one page. */
export const ProjectTasksPager = observer(function ProjectTasksPager(props: { workspaceSlug: string; viewId: string }) {
  const { workspaceSlug, viewId } = props;
  const {
    issuesFilter: { filters },
    issues: { currentPage, fetchIssuesPage, getGroupIssueCount, getIssueLoader, getIssueIds },
  } = useIssues(EIssuesStoreType.GLOBAL);
  // a grouped list keeps loading more per group instead
  const isGrouped = !!filters?.[viewId]?.displayFilters?.group_by;
  const ids = isGrouped ? undefined : getIssueIds();

  const total = getGroupIssueCount(undefined, undefined, false) ?? 0;
  const shown = ids?.length ?? 0;
  const pageCount = Math.ceil(total / PROJECT_TASKS_PAGE_SIZE);
  const loading = !!getIssueLoader();
  if (!ids || pageCount <= 1) return null;

  const first = currentPage * PROJECT_TASKS_PAGE_SIZE + 1;
  const last = Math.min(currentPage * PROJECT_TASKS_PAGE_SIZE + shown, total);
  const go = (page: number) => {
    if (loading || page === currentPage || page < 0 || page >= pageCount) return;
    void fetchIssuesPage(workspaceSlug, viewId, page);
    // the new page starts at its top
    document.getElementById("project-tasks-list-scroll")?.scrollTo({ top: 0 });
  };
  const arrow =
    "grid size-7 place-items-center rounded-md text-secondary hover:bg-layer-transparent-hover disabled:pointer-events-none disabled:opacity-40";

  return (
    <nav
      aria-label="Pages of project tasks"
      className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-t border-subtle bg-surface-1 px-4 py-2"
    >
      <span className="text-caption-md-regular text-tertiary tabular-nums">
        Showing {shown ? `${first}–${last}` : "0"} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={arrow}
          aria-label="Previous page"
          disabled={currentPage === 0 || loading}
          onClick={() => go(currentPage - 1)}
        >
          <ChevronLeftOutline className="size-4" />
        </button>
        {pageList(currentPage, pageCount).map((page, index) =>
          page === "gap" ? (
            // oxlint-disable-next-line react/no-array-index-key -- gaps have no identity of their own
            <span key={`gap-${index}`} className="px-1 text-caption-md-regular text-placeholder">
              …
            </span>
          ) : (
            <button
              key={page}
              type="button"
              aria-label={`Page ${page + 1}`}
              aria-current={page === currentPage ? "page" : undefined}
              disabled={loading}
              onClick={() => go(page)}
              className={cn(
                "h-7 min-w-7 rounded-md px-1.5 text-caption-md-medium tabular-nums",
                page === currentPage
                  ? "bg-accent-primary text-on-color"
                  : "text-secondary hover:bg-layer-transparent-hover hover:text-primary"
              )}
            >
              {page + 1}
            </button>
          )
        )}
        <button
          type="button"
          className={arrow}
          aria-label="Next page"
          disabled={currentPage >= pageCount - 1 || loading}
          onClick={() => go(currentPage + 1)}
        >
          <ChevronRightOutline className="size-4" />
        </button>
      </div>
    </nav>
  );
});
