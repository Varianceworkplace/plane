/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// i18n
import { useTranslation } from "@plane/i18n";
// ui icons
import {
  CyclesOutline,
  MilestoneOutline,
  TimeTrackingOutline,
  DueDateOutline,
  EstimateOutline,
  LabelsOutline,
  MembersOutline,
  ModuleOutline,
  ParentOutline,
  PriorityOutline,
  StartDateOutline,
  StateOutline,
  UserOutline,
} from "@makeplane/propel/icons";
import { DateSelect } from "@plane/blocks/property-select";
import { cn, getDate, renderFormattedPayloadDate, shouldHighlightIssueDueDate } from "@plane/utils";
// components
import { EstimateSelect } from "@/components/dropdowns/estimate/estimate-select";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { MemberSelect } from "@/components/dropdowns/member/member-select";
import { assigneeTeamUpdate, assigneesUpdate } from "@/components/access-control/team-assignment";
import { PrioritySelect } from "@/components/dropdowns/priority/priority-select";
import { StateSelect } from "@/components/dropdowns/state/state-select";
import {
  PROPERTY_TILE_GRID,
  PropertyTile,
  SidebarPropertyListItem,
} from "@/components/common/layout/sidebar/property-list-item";
import { WorkItemMilestoneSelect } from "@/components/milestones/work-item-milestone-select";
import { WorkItemTaskDetails } from "@/components/task-details/work-item-task-details";
import { WorkItemTimeEstimate } from "@/components/worklogs/time-estimate";
// helpers
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserProfile } from "@/hooks/store/user";
// plane web components
import { IssueParentSelectRoot } from "@/components/issues/parent-select-root";
import type { TIssueOperations } from "../issue-detail";
import { IssueCycleSelect } from "../issue-detail/cycle-select";
import { IssueLabel } from "../issue-detail/label";
import { IssueModuleSelect } from "../issue-detail/module-select";

interface IPeekOverviewProperties {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
  issueOperations: TIssueOperations;
  /** "grid": tiles in a card (the side panel and pop-up view); "list": one per row (the full-screen view's column) */
  layout?: "list" | "grid";
}

export const PeekOverviewProperties = observer(function PeekOverviewProperties(props: IPeekOverviewProperties) {
  const { workspaceSlug, projectId, issueId, issueOperations, disabled, layout = "list" } = props;
  const isGrid = layout === "grid";
  // each property is a row of the list, or a tile of the grid
  const Item = isGrid ? PropertyTile : SidebarPropertyListItem;
  const { t } = useTranslation();
  // store hooks
  const { getProjectById } = useProject();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getStateById } = useProjectState();
  const { getUserDetails } = useMember();
  const { data: userProfile } = useUserProfile();
  // derived values
  const issue = getIssueById(issueId);
  if (!issue) return <></>;
  const createdByDetails = getUserDetails(issue?.created_by);
  const projectDetails = getProjectById(issue.project_id);
  const isEstimateEnabled = projectDetails?.estimate;
  const stateDetails = getStateById(issue.state_id);

  const minDate = getDate(issue.start_date);
  minDate?.setDate(minDate.getDate());

  const maxDate = getDate(issue.target_date);
  maxDate?.setDate(maxDate.getDate());

  return (
    <div className={cn(isGrid && "rounded-xl border-[0.5px] border-subtle bg-layer-1 p-4")}>
      <h6 className={cn(isGrid ? "text-body-sm-semibold text-primary" : "text-body-xs-medium")}>
        {t("common.properties")}
      </h6>
      <div className={cn("mt-3 w-full", isGrid ? PROPERTY_TILE_GRID : "space-y-3", disabled && "opacity-60")}>
        <Item icon={StateOutline} label={t("common.state")}>
          <StateSelect
            testId="work-item-state-select"
            value={issue?.state_id}
            onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { state_id: val })}
            projectId={projectId}
            disabled={disabled}
            variant="select-ghost-md"
            tooltip
          />
        </Item>

        {projectDetails?.is_task_details_enabled ? (
          // one person, the "Assigned To" of the Project Task form
          <Item icon={MembersOutline} label="Assigned to">
            <MemberSelect
              testId="work-item-assignee-select"
              value={issue?.assignee_ids?.[0] ?? null}
              onChange={(val) =>
                issueOperations.update(
                  workspaceSlug,
                  projectId,
                  issueId,
                  assigneesUpdate(val ? [val] : [], issue?.assignee_team_id)
                )
              }
              assigneeTeam={{
                value: issue?.assignee_team_id,
                onChange: (teamId) =>
                  issueOperations.update(workspaceSlug, projectId, issueId, assigneeTeamUpdate(teamId)),
              }}
              disabled={disabled}
              projectId={projectId}
              placeholder={t("issue.add.assignee")}
              clearable
              clearLabel="No assignee"
              variant="select-ghost-md"
              tooltip={{ heading: "Assigned to" }}
            />
          </Item>
        ) : (
          <Item icon={MembersOutline} label={t("common.assignees")}>
            <MemberSelect
              testId="work-item-assignee-select"
              value={issue?.assignee_ids ?? []}
              onChange={(val) =>
                issueOperations.update(workspaceSlug, projectId, issueId, assigneesUpdate(val, issue?.assignee_team_id))
              }
              assigneeTeam={{
                value: issue?.assignee_team_id,
                onChange: (teamId) =>
                  issueOperations.update(workspaceSlug, projectId, issueId, assigneeTeamUpdate(teamId)),
              }}
              disabled={disabled}
              projectId={projectId}
              placeholder={t("issue.add.assignee")}
              multiple
              variant="select-ghost-md"
              showLabel={(issue?.assignee_ids?.length ?? 0) <= 1}
              tooltip={{ heading: t("common.assignees") }}
            />
          </Item>
        )}

        <Item icon={PriorityOutline} label={t("common.priority")}>
          <PrioritySelect
            testId="work-item-priority-select"
            value={issue?.priority}
            onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { priority: val })}
            disabled={disabled}
            variant="select-ghost-md"
            tooltip
          />
        </Item>

        {createdByDetails && (
          <Item icon={UserOutline} label={t("common.created_by")} childrenClassName="px-2">
            <ButtonAvatars
              showTooltip
              userIds={createdByDetails?.display_name?.includes("-intake") ? null : createdByDetails?.id}
            />
            <span className="grow truncate text-body-xs-medium leading-5 text-secondary">
              {createdByDetails?.display_name?.includes("-intake") ? "Variance" : createdByDetails?.display_name}
            </span>
          </Item>
        )}

        <Item icon={StartDateOutline} label={t("common.order_by.start_date")}>
          <DateSelect
            testId="work-item-start-date-select"
            value={getDate(issue.start_date) ?? null}
            onChange={(val) =>
              issueOperations.update(workspaceSlug, projectId, issueId, {
                start_date: val ? renderFormattedPayloadDate(val) : null,
              })
            }
            placeholder={t("issue.add.start_date")}
            maxDate={maxDate ?? undefined}
            disabled={disabled}
            clearable
            weekStartsOn={userProfile?.start_of_the_week}
            variant="select-ghost-md"
            showTooltip
            tooltipHeading={t("common.order_by.start_date")}
          />
        </Item>

        <Item icon={DueDateOutline} label={t("common.order_by.due_date")}>
          <div className="flex w-full items-center gap-2">
            <DateSelect
              testId="work-item-due-date-select"
              value={getDate(issue.target_date) ?? null}
              onChange={(val) =>
                issueOperations.update(workspaceSlug, projectId, issueId, {
                  target_date: val ? renderFormattedPayloadDate(val) : null,
                })
              }
              placeholder={t("issue.add.due_date")}
              minDate={minDate ?? undefined}
              disabled={disabled}
              clearable
              className={cn({
                "text-danger-primary": shouldHighlightIssueDueDate(issue.target_date, stateDetails?.group),
              })}
              weekStartsOn={userProfile?.start_of_the_week}
              variant="select-ghost-md"
              showTooltip
              tooltipHeading={t("common.order_by.due_date")}
            />
          </div>
        </Item>

        {isEstimateEnabled && (
          <Item icon={EstimateOutline} label={t("common.estimate")}>
            <EstimateSelect
              value={issue.estimate_point ?? undefined}
              onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { estimate_point: val })}
              projectId={projectId}
              disabled={disabled}
              variant="select-ghost-md"
              placeholder={t("common.none")}
              tooltip
            />
          </Item>
        )}

        {projectDetails?.module_view && (
          <Item icon={ModuleOutline} label={t("common.modules")}>
            <IssueModuleSelect
              className="w-full grow"
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
              issueOperations={issueOperations}
              disabled={disabled}
            />
          </Item>
        )}

        {projectDetails?.cycle_view && (
          <Item icon={CyclesOutline} label={t("common.cycle")} appendElement={null}>
            <IssueCycleSelect
              className="h-7.5 w-full grow"
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
              issueOperations={issueOperations}
              disabled={disabled}
            />
          </Item>
        )}

        {projectDetails?.is_milestone_enabled && (
          <Item icon={MilestoneOutline} label="Milestone" appendElement={null}>
            <WorkItemMilestoneSelect
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
              dueDate={issue.target_date}
              disabled={disabled}
            />
          </Item>
        )}

        {projectDetails?.is_time_tracking_enabled && (
          <Item icon={TimeTrackingOutline} label="Time spent" appendElement={null}>
            <WorkItemTimeEstimate
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
              disabled={disabled}
            />
          </Item>
        )}

        <Item icon={ParentOutline} label={t("common.parent")}>
          <IssueParentSelectRoot
            className="h-7.5 w-full grow"
            disabled={disabled}
            issueId={issueId}
            issueOperations={issueOperations}
            projectId={projectId}
            workspaceSlug={workspaceSlug}
          />
        </Item>

        <Item icon={LabelsOutline} label={t("common.labels")}>
          <IssueLabel workspaceSlug={workspaceSlug} projectId={projectId} issueId={issueId} disabled={disabled} />
        </Item>

        {!isGrid && projectDetails?.is_task_details_enabled && (
          <WorkItemTaskDetails
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            issueId={issueId}
            disabled={disabled}
          />
        )}
      </div>
      {/* in the grid: the Project Task fields as a second set of tiles, under their own heading */}
      {isGrid && projectDetails?.is_task_details_enabled && (
        <div className={cn("mt-4", disabled && "opacity-60")}>
          <WorkItemTaskDetails
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            issueId={issueId}
            disabled={disabled}
            layout="grid"
          />
        </div>
      )}
    </div>
  );
});
