/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { ProjectsOutline } from "@makeplane/propel/icons";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// components
import { IssueActivityBlockComponent } from "./";

type TIssueProjectActivity = { activityId: string; ends: "top" | "bottom" | undefined };

/** The task moved to another project ("Related to"), in the server's words: "Old project (OLD-12)" -> "New (NEW-3)". */
export const IssueProjectActivity = observer(function IssueProjectActivity(props: TIssueProjectActivity) {
  const { activityId, ends } = props;
  const {
    activity: { getActivityById },
  } = useIssueDetail();
  const activity = getActivityById(activityId);
  if (!activity) return <></>;

  return (
    <IssueActivityBlockComponent
      icon={<ProjectsOutline width={14} height={14} className="text-secondary" aria-hidden="true" />}
      activityId={activityId}
      ends={ends}
    >
      moved the project task from <span className="font-medium text-primary">{activity.old_value}</span> to{" "}
      <span className="font-medium text-primary">{activity.new_value}</span>.
    </IssueActivityBlockComponent>
  );
});
