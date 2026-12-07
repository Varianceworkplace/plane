/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// lib
import { useOnWorkItemSaved } from "@/lib/work-item-events";
// local imports
import { useRefreshTaskList } from "./use-refresh-task-list";

/**
 * Keeps the task list on screen in step with changes (user's request, 7 Dec 2026): once a task's change is saved
 * (its name, status, any field, its task details or expected time), the list loads again in its own order, so with
 * "Latest changed" the task just changed moves to the top, without a refresh. Filters, tab and pages stay as they are.
 */
export function LiveTaskList() {
  const refreshTaskList = useRefreshTaskList();
  useOnWorkItemSaved(refreshTaskList, 300);
  return null;
}
