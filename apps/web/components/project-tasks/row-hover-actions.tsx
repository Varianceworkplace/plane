/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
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
  "h-7 rounded-md border-[0.5px] border-strong bg-surface-1 px-2.5 text-caption-md-medium whitespace-nowrap text-secondary hover:border-accent-strong hover:text-accent-primary";

/**
 * Projects › Project Tasks: "Log time" and "Edit" in words on a row while the pointer is over it — the same Log work
 * dialog as on the task page and the same edit dialog as the row's menu.
 */
export const ProjectTaskRowHoverActions = observer(function ProjectTaskRowHoverActions(props: {
  issue: TIssue;
  canEdit: boolean;
}) {
  const { issue, canEdit } = props;
  const { workspaceSlug: routeSlug } = useParams();
  const workspaceSlug = typeof routeSlug === "string" ? routeSlug : "";
  const containerRef = useRef<HTMLDivElement>(null);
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
    <div
      ref={containerRef}
      className="contents"
      onClick={(e) => {
        // the row is a link: don't open the task. Clicks inside the dialogs (portals) only need to stop bubbling;
        // clicks on the buttons themselves must also not follow the link.
        e.stopPropagation();
        if (containerRef.current?.contains(e.target as Node)) e.preventDefault();
      }}
    >
      {/* just left of the Timer column, over the end of "Assigned to", on the row's own hover colour so nothing
          shows through; the row's values don't move */}
      <div className="absolute top-1/2 right-full z-[1] mr-2 hidden -translate-y-1/2 rounded-md bg-surface-1 [mask-image:linear-gradient(to_right,transparent,black_16px)] group-hover/list-block:block">
        <div className="flex items-center gap-1.5 rounded-md bg-layer-transparent-hover py-1 pr-1 pl-6">
          {canLogTime && (
            <button type="button" className={actionClassName} onClick={() => setLogOpen(true)}>
              Log time
            </button>
          )}
          {canEdit && (
            <button type="button" className={actionClassName} onClick={() => setEditOpen(true)}>
              Edit
            </button>
          )}
        </div>
      </div>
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
    </div>
  );
});
