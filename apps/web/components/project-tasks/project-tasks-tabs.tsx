/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import useSWR from "swr";
// plane imports
import { EIssuesStoreType } from "@plane/types";
import { cn } from "@plane/utils";
// hooks
import { useIssues } from "@/hooks/store/use-issues";
// services
import { WorkspaceService } from "@/services/workspace.service";
import type { TProjectTaskTab } from "@/store/issue/workspace/filter.store";
import { useOnWorkItemSaved } from "@/lib/work-item-events";

const workspaceService = new WorkspaceService();

const TABS: { key: TProjectTaskTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "todo", label: "To do" },
  { key: "in_progress", label: "In progress" },
  { key: "on_hold", label: "On hold" },
  { key: "completed", label: "Completed" },
  { key: "overdue", label: "Overdue" },
];

/** List params that don't narrow the counts: the page, the grouping and the tab itself. */
const NOT_FOR_COUNTS = new Set(["cursor", "per_page", "group_by", "sub_group_by", "order_by", "task_tab", "expand"]);

/**
 * Projects › Project Tasks: quick tabs over the list — All, To do, In progress, On hold, Completed, Overdue — each with
 * how many tasks it holds for the other filters (search, assigned to, dates, filters). A tab only narrows the list;
 * the filters next to it keep working as before (user's request, 3 Dec 2026).
 */
export const ProjectTasksTabs = observer(function ProjectTasksTabs(props: { workspaceSlug: string; viewId: string }) {
  const { workspaceSlug, viewId } = props;
  const {
    issuesFilter: { taskTab, updateTaskTab, getFilterParams },
    issues: { getIssueIds },
    issueMap,
  } = useIssues(EIssuesStoreType.GLOBAL);
  const activeTab = taskTab[viewId] ?? "all";

  const params: Record<string, string | boolean | undefined> = {};
  for (const [key, value] of Object.entries(
    getFilterParams({ canGroup: false, perPageCount: 1 }, viewId, undefined, undefined, undefined)
  ))
    if (!NOT_FOR_COUNTS.has(key)) params[key] = value;
  // the counts follow the list: when it reloads or a task on it changes status or due date, ask again
  const listedIds = getIssueIds() ?? [];
  const listed = listedIds
    .map((id) => `${id}:${issueMap[id]?.state_id ?? ""}:${issueMap[id]?.target_date ?? ""}`)
    .join(",");

  const { data: counts, mutate: refreshCounts } = useSWR(
    ["PROJECT_TASK_TAB_COUNTS", workspaceSlug, JSON.stringify(params), activeTab, listed],
    () => workspaceService.getViewIssueTabCounts(workspaceSlug, params),
    { revalidateOnFocus: false, keepPreviousData: true }
  );
  // and again once the server has a change: the request above goes out as the screen changes, which can be before
  // the server has saved it, and then the counts lag one change behind (user's request, 7 Dec 2026)
  useOnWorkItemSaved(() => void refreshCounts());

  return (
    <div
      role="tablist"
      aria-label="Show tasks by status"
      className="vertical-scrollbar scrollbar-sm flex flex-shrink-0 items-center gap-1 overflow-x-auto border-b border-subtle px-page-x"
    >
      {TABS.map(({ key, label }) => {
        const count = counts?.[key];
        const selected = activeTab === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => updateTaskTab(workspaceSlug, viewId, key)}
            className={cn(
              "-mb-px flex flex-shrink-0 items-center gap-1.5 border-b-2 px-3 pt-2.5 pb-2 text-body-xs-semibold whitespace-nowrap transition-colors",
              selected ? "border-accent-strong text-primary" : "border-transparent text-secondary hover:text-primary"
            )}
          >
            {label}
            <span
              className={cn(
                "min-w-5 rounded-full px-1.5 text-center text-caption-md-medium tabular-nums",
                selected
                  ? "bg-accent-primary text-on-color"
                  : key === "overdue" && count
                    ? "bg-danger-subtle text-danger-primary"
                    : "bg-layer-3 text-secondary"
              )}
            >
              {count ?? "–"}
            </span>
          </button>
        );
      })}
    </div>
  );
});
