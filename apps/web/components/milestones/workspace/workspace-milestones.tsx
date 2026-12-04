/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useMemo, useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import {
  AddOutline,
  DeleteOutline,
  EditOutline,
  MoreHorizontalOutline,
  SearchOutline,
  StateOutline,
} from "@makeplane/propel/icons";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import { EmptyStateCompact } from "@plane/blocks/empty-state";
import type { ProjectOption } from "@plane/blocks/property-select";
import { ProjectSelect } from "@plane/blocks/property-select";
import { Select } from "@plane/blocks/select";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { renderFormattedDate } from "@plane/utils";
// hooks
import { MemberSelect } from "@/components/dropdowns/member/member-select";
import { useProject } from "@/hooks/store/use-project";
import useSize from "@/hooks/use-window-size";
import { useUser, useUserPermissions } from "@/hooks/store/user";
// local imports
import { MilestoneProgressIcon, useMilestoneOptions, useWorkspaceMilestones } from "../helpers";
import { MilestoneAssignee, MilestoneStatusBadge } from "../milestone-fields";
import { DeleteMilestoneModal, MilestoneFormModal } from "../milestone-modals";
import type { TMilestone } from "../types";

type Props = {
  workspaceSlug: string;
};

type TStatusOption = { id: string; label: string };

const dateCell = (value: string | null) =>
  value ? renderFormattedDate(value) : <span className="text-placeholder">—</span>;

const HEAD_CLASSNAME = "truncate px-3 py-2 text-left text-caption-md-medium whitespace-nowrap text-tertiary";
/** Below this screen width the table is compact: the project under the title, both dates in one column. */
const COMPACT_BELOW = 1440;
const CELL_CLASSNAME = "px-3 py-2.5 align-middle";

/**
 * Every project's milestones in one place (sidebar › Project Milestones): the projects with milestones turned on
 * where the user is an admin or member; with role-based access on, every project their roles let them see
 * milestones of. Adding one here also picks its project ("Related to").
 */
export const WorkspaceMilestones = observer(function WorkspaceMilestones(props: Props) {
  const { workspaceSlug } = props;
  const { milestones, mutate, isLoading } = useWorkspaceMilestones(workspaceSlug);
  const { getProjectById } = useProject();
  // narrower screens: every value stays, in fewer columns (no cut-off columns, user's request, 4 Dec 2026)
  const [screenWidth] = useSize();
  const compact = screenWidth < COMPACT_BELOW;
  const { allowPermissions, canAccess, canInProject } = useUserPermissions();
  const canCreate = canAccess("milestones", "create", workspaceSlug);
  // what the person may do with one milestone: the project's milestone pages need an admin or member there
  // (as on those pages); others only see it in this list
  const rowAccess = (projectId: string) => {
    const isMember = allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspaceSlug,
      projectId
    );
    return {
      canOpen: isMember && canInProject("milestones", "view", projectId, workspaceSlug),
      canEdit: isMember && canInProject("milestones", "edit", projectId, workspaceSlug),
      canDelete: isMember && canInProject("milestones", "delete", projectId, workspaceSlug),
    };
  };
  const options = useMilestoneOptions(workspaceSlug);
  // states
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  // whose milestones: the signed-in person's first (user's request, 2 Dec 2026); clearing it shows everyone's
  const { data: currentUser } = useUser();
  const [assigneeFilter, setAssigneeFilter] = useState<string[]>(() => (currentUser?.id ? [currentUser.id] : []));
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<TMilestone | null>(null);
  const [deleting, setDeleting] = useState<TMilestone | null>(null);

  // only the projects that have milestones on the page; the ones the person can't open come by name only
  const projectOptions = useMemo<ProjectOption[]>(() => {
    const names = new Map((milestones ?? []).map((milestone) => [milestone.project_id, milestone.project_name ?? ""]));
    return [...names].map(([id, name]) => {
      const project = getProjectById(id);
      return project
        ? { id: project.id, name: project.name, identifier: project.identifier, logo_props: project.logo_props }
        : { id, name };
    });
  }, [milestones, getProjectById]);
  const getProjects = useCallback(
    async ({ search: query }: { search?: string }) => {
      const text = query?.trim().toLowerCase();
      const results = projectOptions.filter(
        (project) => !text || `${project.name} ${project.identifier ?? ""}`.toLowerCase().includes(text)
      );
      return { results, next_page_results: false };
    },
    [projectOptions]
  );
  const statusOptions = useMemo<TStatusOption[]>(
    () => (options?.status ?? []).map((status) => ({ id: status, label: status })),
    [options]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (milestones ?? []).filter(
      (milestone) =>
        (!query || milestone.title.toLowerCase().includes(query)) &&
        (!projectFilter.length || projectFilter.includes(milestone.project_id)) &&
        (!statusFilter.length || statusFilter.includes(milestone.status)) &&
        (!assigneeFilter.length || (!!milestone.assigned_to_id && assigneeFilter.includes(milestone.assigned_to_id)))
    );
  }, [milestones, search, projectFilter, statusFilter, assigneeFilter]);
  const hasFilters =
    !!search.trim() || projectFilter.length > 0 || statusFilter.length > 0 || assigneeFilter.length > 0;

  return (
    <div className="flex h-full w-full flex-col">
      {/* toolbar */}
      <div className="variance-filters flex flex-wrap items-center gap-2 border-b-[0.5px] border-subtle px-page-x py-2.5">
        <span className="mr-auto text-body-sm-medium text-primary">
          Milestones <span className="text-tertiary">{milestones?.length ?? ""}</span>
        </span>
        <div className="w-52">
          <InputGroup size="md">
            <span className="flex items-center pl-2 text-tertiary">
              <SearchOutline className="size-3.5" />
            </span>
            <Input
              size="md"
              aria-label="Search milestones"
              placeholder="Search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </InputGroup>
        </div>
        <ProjectSelect
          multiple
          variant="pill-md"
          getValues={getProjects}
          value={projectOptions.filter((project) => projectFilter.includes(project.id))}
          onChange={setProjectFilter}
          placeholder="Projects"
          searchPlaceholder="Search projects"
        />
        <MemberSelect
          multiple
          testId="milestone-assignee-filter"
          activeOnly
          value={assigneeFilter}
          onChange={setAssigneeFilter}
          variant="pill-md"
          placeholder="Assigned to"
          tooltip={{ heading: "Assigned to", emptyContent: "Everyone" }}
        />
        <Select<TStatusOption>
          multiple
          getValues={() => statusOptions}
          value={statusOptions.filter((status) => statusFilter.includes(status.id))}
          onChange={setStatusFilter}
          getOptionValue={(status) => status.id}
          getOptionLabel={(status) => status.label}
          showSearch={false}
          pinSelected={false}
        >
          <Select.Trigger<TStatusOption>
            variant="pill-md"
            prependIcon={() => <StateOutline aria-hidden="true" className="size-3 text-secondary" />}
          >
            {(selected) =>
              selected.length === 0
                ? "Status"
                : selected.length === 1
                  ? selected[0].label
                  : `${selected.length} statuses`
            }
          </Select.Trigger>
        </Select>
        {canCreate && (
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            label="Add milestone"
            icon={<Icon icon={AddOutline} />}
            onClick={() => setCreateOpen(true)}
          />
        )}
      </div>

      {/* rows */}
      {isLoading && !milestones ? (
        <div className="flex flex-col gap-2 px-page-x py-4">
          {Array.from({ length: 3 }).map((_, index) => (
            // oxlint-disable-next-line react/no-array-index-key
            <div key={index} className="h-10 animate-pulse rounded-md bg-layer-1" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center px-page-x py-16">
          <EmptyStateCompact
            title={hasFilters ? "No milestones match these filters" : "No milestones yet"}
            description={
              hasFilters
                ? "Try a different name, project or status."
                : "Milestones of every project you can see show up here. Turn milestones on in a project's Settings › Features, then add one."
            }
            assetKey={hasFilters ? "search-compact" : "project"}
            assetClassName="size-20"
            align="center"
            actions={
              hasFilters || !canCreate ? undefined : [{ label: "Add milestone", onClick: () => setCreateOpen(true) }]
            }
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          {/* fixed column widths that fit the screen: a long title or project name ends in "…" (whole on hover) instead
              of pushing Status, dates and Progress off the edge; below 1000px wide the table scrolls sideways
              (user's request, 4 Dec 2026) */}
          <table
            className={`w-full table-fixed border-collapse text-body-xs-regular text-primary ${compact ? "min-w-[720px]" : "min-w-[1000px]"}`}
          >
            <colgroup>
              <col />
              {!compact && <col className="w-[22%]" />}
              <col className="w-[120px]" />
              <col className={compact ? "w-[160px]" : "w-[180px]"} />
              {compact ? (
                <col className="w-[150px]" />
              ) : (
                <>
                  <col className="w-[110px]" />
                  <col className="w-[110px]" />
                </>
              )}
              <col className="w-[120px]" />
              <col className="w-14" />
            </colgroup>
            <thead>
              <tr className="border-b-[0.5px] border-subtle">
                <th className={`${HEAD_CLASSNAME} pl-page-x`}>
                  {compact ? "Milestone · Related to" : "Phase / Release / Milestone"}
                </th>
                {!compact && <th className={HEAD_CLASSNAME}>Related to</th>}
                <th className={HEAD_CLASSNAME}>Status</th>
                <th className={HEAD_CLASSNAME}>Assigned to</th>
                {compact ? (
                  <th className={HEAD_CLASSNAME}>Dates</th>
                ) : (
                  <>
                    <th className={HEAD_CLASSNAME}>Start date</th>
                    <th className={HEAD_CLASSNAME}>End date</th>
                  </>
                )}
                <th className={`${HEAD_CLASSNAME} text-right`}>Progress</th>
                <th className="w-10 pr-page-x" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((milestone) => {
                const project = getProjectById(milestone.project_id);
                const { canOpen, canEdit, canDelete } = rowAccess(milestone.project_id);
                return (
                  <tr key={milestone.id} className="border-b-[0.5px] border-subtle hover:bg-layer-transparent-hover">
                    <td className={`${CELL_CLASSNAME} pl-page-x`}>
                      <span className="flex min-w-0 items-center gap-2">
                        <MilestoneProgressIcon milestone={milestone} />
                        {/* the project's own page for its members; a read-only page for everyone else */}
                        <Link
                          href={
                            canOpen
                              ? `/${workspaceSlug}/projects/${milestone.project_id}/milestones/${milestone.id}`
                              : `/${workspaceSlug}/milestones/${milestone.id}`
                          }
                          className="truncate text-body-sm-medium hover:underline"
                          title={milestone.title}
                        >
                          {milestone.title}
                        </Link>
                      </span>
                      {compact && (
                        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 pl-6 text-caption-md-regular text-secondary">
                          {project?.logo_props && <Logo logo={project.logo_props} size={12} />}
                          <span className="truncate" title={project?.name ?? milestone.project_name ?? undefined}>
                            {project?.name ?? (milestone.project_name || "—")}
                          </span>
                        </span>
                      )}
                    </td>
                    {!compact && (
                      <td className={CELL_CLASSNAME}>
                        <span className="flex min-w-0 items-center gap-1.5">
                          {project?.logo_props && <Logo logo={project.logo_props} size={14} />}
                          <span className="truncate" title={project?.name ?? milestone.project_name ?? undefined}>
                            {project?.name ?? (milestone.project_name || "—")}
                          </span>
                        </span>
                      </td>
                    )}
                    <td className={CELL_CLASSNAME}>
                      {milestone.status ? (
                        <MilestoneStatusBadge status={milestone.status} />
                      ) : (
                        <span className="text-placeholder">—</span>
                      )}
                    </td>
                    <td className={CELL_CLASSNAME}>
                      <MilestoneAssignee userId={milestone.assigned_to_id} />
                    </td>
                    {compact ? (
                      <td className={`${CELL_CLASSNAME} text-secondary`}>
                        <span className="block whitespace-nowrap">{dateCell(milestone.start_date)} →</span>
                        <span className="block whitespace-nowrap">{dateCell(milestone.target_date)}</span>
                      </td>
                    ) : (
                      <>
                        <td className={`${CELL_CLASSNAME} whitespace-nowrap text-secondary`}>
                          {dateCell(milestone.start_date)}
                        </td>
                        <td className={`${CELL_CLASSNAME} whitespace-nowrap text-secondary`}>
                          {dateCell(milestone.target_date)}
                        </td>
                      </>
                    )}
                    <td
                      className={`${CELL_CLASSNAME} text-right whitespace-nowrap text-secondary tabular-nums`}
                      title={`${milestone.completed_items} of ${milestone.total_items} project tasks done`}
                    >
                      {milestone.progress}% · {milestone.completed_items}/{milestone.total_items}
                    </td>
                    <td className={`${CELL_CLASSNAME} pr-page-x`}>
                      {(canEdit || canDelete) && (
                        <Menu>
                          <MenuTrigger
                            render={
                              <IconButton
                                variant="ghost"
                                size="sm"
                                icon={<Icon icon={MoreHorizontalOutline} />}
                                aria-label={`${milestone.title} options`}
                              />
                            }
                          />
                          <MenuContent side="bottom" align="end">
                            {canEdit && (
                              <MenuItem
                                label="Edit"
                                icon={<Icon icon={EditOutline} />}
                                onClick={() => setEditing(milestone)}
                              />
                            )}
                            {canDelete && (
                              <MenuItem
                                label="Delete"
                                icon={<Icon icon={DeleteOutline} />}
                                onClick={() => setDeleting(milestone)}
                              />
                            )}
                          </MenuContent>
                        </Menu>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <MilestoneFormModal
        open={createOpen || !!editing}
        workspaceSlug={workspaceSlug}
        projectId={editing?.project_id ?? ""}
        milestone={editing}
        onClose={(saved) => {
          setCreateOpen(false);
          setEditing(null);
          if (saved) void mutate();
        }}
      />
      <DeleteMilestoneModal
        open={!!deleting}
        workspaceSlug={workspaceSlug}
        projectId={deleting?.project_id ?? ""}
        milestone={deleting}
        onClose={(deleted) => {
          setDeleting(null);
          if (deleted) void mutate();
        }}
      />
    </div>
  );
});
