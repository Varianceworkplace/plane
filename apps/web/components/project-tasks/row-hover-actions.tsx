/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { ClockOutline, EditOutline } from "@makeplane/propel/icons";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import type { TIssue } from "@plane/types";
import { EIssuesStoreType } from "@plane/types";
// components
import { CreateUpdateIssueModal } from "@/components/issues/issue-modal/modal";
import { LogWorkModal } from "@/components/worklogs/log-work-modal";
import { useRefreshTaskList } from "@/components/worklogs/use-refresh-task-list";
import { useShowSavedTime } from "@/components/worklogs/use-show-saved-time";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";

const actionClassName =
  "inline-flex items-center gap-1 rounded-sm text-caption-sm-medium whitespace-nowrap text-accent-primary hover:underline focus-visible:underline focus-visible:outline-none";

/**
 * Projects › Project Tasks: "Manual time" and "Edit" next to a task's number while the pointer is over its row — the
 * same Log work dialog as on the task page and the same edit dialog as the row's menu (user's request, 4 Dec 2026).
 */
export const ProjectTaskRowHoverActions = observer(function ProjectTaskRowHoverActions(props: {
  issue: TIssue;
  canEdit: boolean;
}) {
  const { issue, canEdit } = props;
  const { workspaceSlug: routeSlug } = useParams();
  const workspaceSlug = typeof routeSlug === "string" ? routeSlug : "";
  const containerRef = useRef<HTMLSpanElement>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const { getProjectById } = useProject();
  const { allowPermissions } = useUserPermissions();
  const showSavedTime = useShowSavedTime(workspaceSlug);
  const refreshTaskList = useRefreshTaskList();

  const projectId = issue.project_id ?? "";
  // as "Log work" on the task page: time tracking on, an Admin or Member of the project, not archived
  const canLogTime =
    !!projectId &&
    !!getProjectById(projectId)?.is_time_tracking_enabled &&
    !issue.archived_at &&
    allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspaceSlug,
      projectId
    );
  if (!workspaceSlug || !projectId || (!canLogTime && !canEdit)) return null;

  return (
    // oxlint-disable-next-line jsx_a11y/click-events-have-key-events, jsx_a11y/no-static-element-interactions
    <span
      ref={containerRef}
      className="contents"
      onClick={(e) => {
        // the row is a link: don't open the task. Clicks inside the dialogs (portals) only need to stop bubbling;
        // clicks on the buttons themselves must also not follow the link.
        e.stopPropagation();
        if (containerRef.current?.contains(e.target as Node)) e.preventDefault();
      }}
    >
      {/* on the task number's line, in words, while the pointer is over the row (or it has keyboard focus): they take
          the free space after the number, so nothing on the row is covered or moves */}
      <span className="hidden items-center gap-1.5 group-focus-within/list-block:inline-flex group-hover/list-block:inline-flex">
        {canLogTime && (
          <>
            <span aria-hidden className="text-placeholder">
              ·
            </span>
            <button
              type="button"
              className={actionClassName}
              title="Add time manually"
              onClick={() => setLogOpen(true)}
            >
              <ClockOutline className="size-3" />
              {/* below 1440px wide, the icon alone (its tooltip says what it does) so the task number stays whole */}
              <span className="max-[1439px]:sr-only">Manual time</span>
            </button>
          </>
        )}
        {canEdit && (
          <>
            <span aria-hidden className="text-placeholder">
              ·
            </span>
            <button type="button" className={actionClassName} title="Edit task" onClick={() => setEditOpen(true)}>
              <EditOutline className="size-3" />
              <span className="max-[1439px]:sr-only">Edit</span>
            </button>
          </>
        )}
      </span>
      {canLogTime && (
        <LogWorkModal
          open={logOpen}
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          issueId={issue.id}
          onClose={(saved, issueStateId) => {
            setLogOpen(false);
            if (!saved) return;
            showSavedTime(projectId, issue.id, issueStateId);
            refreshTaskList();
          }}
        />
      )}
      {canEdit && editOpen && (
        <CreateUpdateIssueModal
          isOpen={editOpen}
          onClose={() => setEditOpen(false)}
          data={issue}
          storeType={EIssuesStoreType.GLOBAL}
        />
      )}
    </span>
  );
});
