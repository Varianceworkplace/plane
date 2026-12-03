/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import { useParams } from "next/navigation";
// plane imports
import { EIssuesStoreType } from "@plane/types";
// hooks
import { useIssues } from "@/hooks/store/use-issues";

/**
 * Time logged on a task, or its timer started, stopped or discarded, makes it the task's latest change (the server
 * marks it), so the task list on screen (Projects › Project Tasks, or a project's task list) is reloaded in place
 * to move it up among the latest-modified tasks (user's request, 3 Dec 2026). Elsewhere it does nothing.
 */
export const useRefreshTaskList = () => {
  const { workspaceSlug, globalViewId, projectId, cycleId, moduleId, viewId } = useParams();
  const { issues: workspaceIssues } = useIssues(EIssuesStoreType.GLOBAL);
  const { issues: projectIssues } = useIssues(EIssuesStoreType.PROJECT);

  return useCallback(() => {
    const slug = workspaceSlug?.toString();
    if (!slug) return;
    if (globalViewId) {
      void workspaceIssues.fetchIssuesWithExistingPagination(slug, globalViewId.toString(), "mutation");
      return;
    }
    // a project's own task list (not its cycles, modules or views)
    if (projectId && !cycleId && !moduleId && !viewId)
      void projectIssues.fetchIssuesWithExistingPagination(slug, projectId.toString(), "mutation");
  }, [workspaceSlug, globalViewId, projectId, cycleId, moduleId, viewId, workspaceIssues, projectIssues]);
};
