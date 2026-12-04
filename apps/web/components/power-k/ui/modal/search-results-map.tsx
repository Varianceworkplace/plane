/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import {
  CalendarOutline,
  ClockOutline,
  CyclesOutline,
  DocumentationOutline,
  GridOutline,
  MessageSupportOutline,
  MilestoneOutline,
  ModuleOutline,
  ProjectsOutline,
  UserOutline,
  WorkItemsOutline,
} from "@makeplane/propel/icons";
// plane imports
import type {
  IWorkspaceDefaultSearchResult,
  IWorkspaceIssueSearchResult,
  IWorkspacePageSearchResult,
  IWorkspaceProjectSearchResult,
  IWorkspaceSearchResult,
} from "@plane/types";
import { generateWorkItemLink } from "@plane/utils";
// components
import type { TPowerKSearchResultsKeys } from "@/components/power-k/core/types";
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";

/** Records of Variance's own modules, as the workspace search returns them (plane.app.views.search.base). */
type TVarianceSearchResult = {
  id: string;
  name: string;
  workspace__slug: string;
  ticket_number?: string;
  project__identifier?: string;
  project__name?: string;
  timesheet_no?: string;
  person?: string;
  display_name?: string;
  date?: string;
};

// a code or number before the name, muted, as cycles and projects show theirs
const withPrefix = (prefix: string | undefined, name: string, suffix?: string) => (
  <p>
    {prefix && <span className="text-11 text-tertiary">{prefix}</span>} {name}
    {suffix && <span className="text-11 text-tertiary"> · {suffix}</span>}
  </p>
);

export type TPowerKSearchResultGroupDetails = {
  icon?: React.ComponentType<{ className?: string }>;
  itemName: (item: any) => React.ReactNode;
  path: (item: any, projectId: string | undefined) => string;
  title: string;
};

export const POWER_K_SEARCH_RESULTS_GROUPS_MAP: Record<TPowerKSearchResultsKeys, TPowerKSearchResultGroupDetails> = {
  cycle: {
    icon: CyclesOutline,
    itemName: (cycle: IWorkspaceDefaultSearchResult) => (
      <p>
        <span className="text-11 text-tertiary">{cycle.project__identifier}</span> {cycle.name}
      </p>
    ),
    path: (cycle: IWorkspaceDefaultSearchResult) =>
      `/${cycle?.workspace__slug}/projects/${cycle?.project_id}/cycles/${cycle?.id}`,
    title: "Cycles",
  },
  issue: {
    itemName: (workItem: IWorkspaceIssueSearchResult) => (
      <div className="flex gap-2">
        <IssueIdentifier
          projectId={workItem.project_id}
          issueTypeId={workItem.type_id}
          projectIdentifier={workItem.project__identifier}
          issueSequenceId={workItem.sequence_id}
          size="xs"
        />{" "}
        {workItem.name}
      </div>
    ),
    path: (workItem: IWorkspaceIssueSearchResult) =>
      generateWorkItemLink({
        workspaceSlug: workItem?.workspace__slug,
        projectId: workItem?.project_id,
        issueId: workItem?.id,
        projectIdentifier: workItem.project__identifier,
        sequenceId: workItem?.sequence_id,
      }),
    title: "Project tasks",
  },
  issue_view: {
    icon: WorkItemsOutline,
    itemName: (view: IWorkspaceDefaultSearchResult) => (
      <p>
        <span className="text-11 text-tertiary">{view.project__identifier}</span> {view.name}
      </p>
    ),
    path: (view: IWorkspaceDefaultSearchResult) =>
      `/${view?.workspace__slug}/projects/${view?.project_id}/views/${view?.id}`,
    title: "Views",
  },
  module: {
    icon: ModuleOutline,
    itemName: (module: IWorkspaceDefaultSearchResult) => (
      <p>
        <span className="text-11 text-tertiary">{module.project__identifier}</span> {module.name}
      </p>
    ),
    path: (module: IWorkspaceDefaultSearchResult) =>
      `/${module?.workspace__slug}/projects/${module?.project_id}/modules/${module?.id}`,
    title: "Modules",
  },
  page: {
    icon: DocumentationOutline,
    itemName: (page: IWorkspacePageSearchResult) => (
      <p>
        <span className="text-11 text-tertiary">{page.project__identifiers?.[0]}</span> {page.name}
      </p>
    ),
    path: (page: IWorkspacePageSearchResult, projectId: string | undefined) => {
      let redirectProjectId = page?.project_ids?.[0];
      if (!!projectId && page?.project_ids?.includes(projectId)) redirectProjectId = projectId;
      return redirectProjectId
        ? `/${page?.workspace__slug}/projects/${redirectProjectId}/pages/${page?.id}`
        : `/${page?.workspace__slug}/wiki/${page?.id}`;
    },
    title: "Pages",
  },
  project: {
    icon: ProjectsOutline,
    // its code beside its name, as cycles show theirs
    itemName: (project: IWorkspaceProjectSearchResult) => (
      <p>
        <span className="text-11 text-tertiary">{project?.identifier}</span> {project?.name}
      </p>
    ),
    path: (project: IWorkspaceProjectSearchResult) => `/${project?.workspace__slug}/projects/${project?.id}/summary/`,
    title: "Projects",
  },
  ticket: {
    icon: MessageSupportOutline,
    itemName: (ticket: TVarianceSearchResult) => withPrefix(ticket.ticket_number, ticket.name),
    path: (ticket: TVarianceSearchResult) => `/${ticket.workspace__slug}/tickets/${ticket.id}`,
    title: "Tickets",
  },
  milestone: {
    icon: MilestoneOutline,
    itemName: (milestone: TVarianceSearchResult) =>
      withPrefix(milestone.project__identifier, milestone.name, milestone.project__name),
    path: (milestone: TVarianceSearchResult) => `/${milestone.workspace__slug}/milestones/${milestone.id}`,
    title: "Project Milestones",
  },
  timesheet: {
    icon: ClockOutline,
    itemName: (entry: TVarianceSearchResult) => withPrefix(entry.timesheet_no, entry.name, entry.person),
    path: (entry: TVarianceSearchResult) => `/${entry.workspace__slug}/timesheet/${entry.id}`,
    title: "Time Sheet",
  },
  member: {
    icon: UserOutline,
    itemName: (member: TVarianceSearchResult) => member.name,
    path: (member: TVarianceSearchResult) => `/${member.workspace__slug}/profile/${member.id}`,
    title: "People",
  },
  holiday: {
    icon: CalendarOutline,
    itemName: (holiday: TVarianceSearchResult) => withPrefix(holiday.date, holiday.name),
    path: (holiday: TVarianceSearchResult) => `/${holiday.workspace__slug}/holidays/`,
    title: "Holidays",
  },
  workspace: {
    icon: GridOutline,
    itemName: (workspace: IWorkspaceSearchResult) => workspace?.name,
    path: (workspace: IWorkspaceSearchResult) => `/${workspace?.slug}/`,
    title: "Workspaces",
  },
};
