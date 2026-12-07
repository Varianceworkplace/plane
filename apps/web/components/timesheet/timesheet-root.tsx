/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useSearchParams } from "react-router";
import useSWR, { useSWRConfig } from "swr";
// plane imports
import { Avatar } from "@makeplane/propel/components/avatar";
import { Button } from "@makeplane/propel/components/button";
import { Checkbox } from "@makeplane/propel/components/checkbox";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import {
  CalendarOutline,
  ChevronDownOutline,
  ChevronLeftOutline,
  ChevronRightOutline,
  CloseOutline,
  ExportOutline,
  SearchOutline,
  UploadOutline,
} from "@makeplane/propel/icons";
import { EmptyStateCompact } from "@plane/blocks/empty-state";
import { DateSelect, ProjectSelect } from "@plane/blocks/property-select";
import type { ProjectOption } from "@plane/blocks/property-select";
import { Select } from "@plane/blocks/select";
import { getFileURL, renderFormattedDate, renderFormattedTime } from "@plane/utils";
// components
import { fromReportDate, toReportDate } from "@/components/worklog-reports/helpers";
import { formatWorklogDuration } from "@/components/worklogs/helpers";
import { hoursTypeLabel } from "@/components/worklogs/types";
import type { TWorklogUser } from "@/components/worklogs/types";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUser } from "@/hooks/store/user";
import { useAppRouter } from "@/hooks/use-app-router";
// services
import { TimesheetService } from "@/services/timesheet.service";
// local imports
import { ImportTimesheetDialog } from "./import-dialog";
import { rememberTimesheetListQuery, timesheetEntryHref } from "./list-location";
import type { TTimesheetQuery } from "./types";

const timesheetService = new TimesheetService();
const PER_PAGE = 50;
const EVERYONE = "all";

type TPersonOption = { id: string; label: string; user?: TWorklogUser };

// the list's filters and page live in the address (?person=&project=&from_date=&to_date=&search=&page=), so
// going back from an entry returns to the same list
const QUERY_KEYS = ["person", "project", "from_date", "to_date", "search"] as const;

const readQuery = (params: URLSearchParams): TTimesheetQuery => {
  const query: TTimesheetQuery = { page: Math.max(1, Number(params.get("page")) || 1) };
  QUERY_KEYS.forEach((key) => {
    const value = params.get(key);
    if (value) query[key] = value;
  });
  return query;
};

const writeQuery = (query: TTimesheetQuery) => {
  const params = new URLSearchParams();
  QUERY_KEYS.forEach((key) => {
    const value = query[key];
    if (value) params.set(key, value);
  });
  if (query.page && query.page > 1) params.set("page", String(query.page));
  return params;
};

const DATE = "dd-MM-yyyy";

const personName = (user: TWorklogUser) =>
  `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim() || user.display_name;

/**
 * Time Sheet: the signed-in person's time entries, and the entries of the people they may see. The server decides
 * whom (their own; a PM's team; the levels below theirs in their teams; everyone for HR and admins) and refuses
 * anyone else, so the person picker only lists who it allows.
 */
export const TimesheetRoot = observer(function TimesheetRoot(props: {
  workspaceSlug: string;
  /**
   * A project's Timesheet (its sidebar › Timesheet): only that project's entries, everyone's the person may see
   * unless they pick someone; no project filter (user's request, 2 Dec 2026)
   */
  projectId?: string;
}) {
  const { workspaceSlug, projectId: fixedProjectId } = props;
  const { data: currentUser } = useUser();
  const { workspaceProjectIds, getProjectById } = useProject();
  const router = useAppRouter();
  const [searchParams, setSearchParams] = useSearchParams();
  const addressQuery = useMemo(() => readQuery(searchParams), [searchParams]);
  // what's asked of the server: in a project, that project and (unless someone is picked) everyone
  const query = useMemo<TTimesheetQuery>(
    () =>
      fixedProjectId
        ? { ...addressQuery, project: fixedProjectId, person: addressQuery.person ?? EVERYONE }
        : addressQuery,
    [addressQuery, fixedProjectId]
  );
  const [search, setSearch] = useState(query.search ?? "");
  // the rows picked on this page, for Export Entry (none picked: every entry the filters show)
  const [selected, setSelected] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const { mutate } = useSWRConfig();

  const swrKey = `TIMESHEET_${workspaceSlug}_${JSON.stringify(query)}`;
  useEffect(() => setSelected([]), [swrKey]);
  const { data, error, isLoading } = useSWR(
    workspaceSlug ? swrKey : null,
    () => timesheetService.list(workspaceSlug, { ...query, per_page: PER_PAGE }),
    { revalidateOnFocus: false, keepPreviousData: true }
  );

  // a filter change replaces the address rather than adding a step to the browser's history
  const setQuery = (next: TTimesheetQuery) => setSearchParams(writeQuery(next), { replace: true });
  const update = (patch: TTimesheetQuery) => {
    const next = { ...addressQuery, ...patch, page: patch.page ?? 1 };
    // a project's Timesheet keeps its project out of the address (it's the page's own)
    if (fixedProjectId) delete next.project;
    setQuery(next);
  };
  const listQuery = searchParams.toString();
  // the workspace Time Sheet is where an entry's breadcrumb goes back to
  useEffect(() => {
    if (!fixedProjectId) rememberTimesheetListQuery(listQuery);
  }, [listQuery, fixedProjectId]);
  const openEntry = (entryId: string, newTab: boolean) => {
    const href = timesheetEntryHref(workspaceSlug, entryId);
    if (newTab) window.open(href, "_blank", "noopener");
    else router.push(href);
  };

  // ------------------------------------------------------------ options
  const personOptions = useMemo<TPersonOption[]>(() => {
    const people = data?.people ?? [];
    return [
      ...people.map((user) => ({
        id: user.id,
        label: user.id === currentUser?.id ? `${personName(user)} (me)` : personName(user),
        user,
      })),
      ...(data?.can_view_others ? [{ id: EVERYONE, label: "Everyone I can see" }] : []),
    ];
  }, [data?.people, data?.can_view_others, currentUser?.id]);
  // whose time is shown: one person, several (the picker's checkboxes), or everyone the viewer may see
  const defaultPerson = fixedProjectId ? EVERYONE : (currentUser?.id ?? "");
  const pickedPeople = new Set((query.person ?? data?.person ?? defaultPerson).split(",").filter(Boolean));
  const selectedPeople = personOptions.filter((option) => pickedPeople.has(option.id));
  const pickPeople = (ids: string[]) => {
    // "Everyone I can see" on its own; picking a person after it replaces it
    const next =
      ids.includes(EVERYONE) && !pickedPeople.has(EVERYONE) ? [EVERYONE] : ids.filter((id) => id !== EVERYONE);
    const value = next.join(",");
    // nobody picked, or just the default: the default (the address leaves it out)
    update({ person: !value || value === defaultPerson ? undefined : value });
  };
  const peopleLabel =
    selectedPeople.length === 1
      ? selectedPeople[0].label
      : selectedPeople.length > 1
        ? `${selectedPeople.length} people`
        : "Me";

  const projectOptions = useMemo<ProjectOption[]>(
    () =>
      (workspaceProjectIds ?? [])
        .map((id) => getProjectById(id))
        .filter((project): project is NonNullable<typeof project> => !!project && !project.archived_at)
        .map((project) => ({
          id: project.id,
          name: project.name,
          identifier: project.identifier,
          logo_props: project.logo_props,
        })),
    [workspaceProjectIds, getProjectById]
  );
  const getProjects = async ({ search: term }: { search?: string }) => {
    const value = term?.trim().toLowerCase();
    return {
      results: projectOptions.filter(
        (project) => !value || `${project.name} ${project.identifier ?? ""}`.toLowerCase().includes(value)
      ),
      next_page_results: false,
    };
  };

  const pickedProjects = new Set((fixedProjectId ? "" : (query.project ?? "")).split(",").filter(Boolean));
  const fromDate = fromReportDate(query.from_date);
  const toDate = fromReportDate(query.to_date);
  const hasFilters = !!((!fixedProjectId && query.project) || query.from_date || query.to_date || query.search);
  const page = data?.page ?? 1;
  const pages = data ? Math.max(1, Math.ceil(data.total_count / PER_PAGE)) : 1;
  const columns = 9;
  const pageIds = data?.results.map((entry) => entry.id) ?? [];
  const allPicked = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const toggle = (id: string) =>
    setSelected((previous) => (previous.includes(id) ? previous.filter((other) => other !== id) : [...previous, id]));
  const exportEntries = (type: "csv" | "xlsx") =>
    window.open(timesheetService.downloadUrl(workspaceSlug, query, type, selected), "_self");
  const exportScope = selected.length
    ? `${selected.length} selected ${selected.length === 1 ? "entry" : "entries"}`
    : `All ${data?.total_count ?? 0} ${data?.total_count === 1 ? "entry" : "entries"} shown by the filters`;

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto px-page-x py-6">
      <div className="variance-filters flex flex-wrap items-center gap-2">
        {data?.can_view_others && (
          <div className="w-60 rounded-md border-[0.5px] border-subtle">
            <Select<TPersonOption>
              multiple
              getValues={() => personOptions}
              value={selectedPeople}
              // several at once, with checkboxes (user's request, 4 Dec 2026); the default is the person themselves,
              // in a project everyone
              onChange={pickPeople}
              // names the picker for screen readers: "Whose time, <person>"
              placeholder="Whose time"
              getOptionValue={(option) => option.id}
              getOptionLabel={(option) => option.label}
              showSearch={personOptions.length > 8}
              pinSelected={false}
            >
              <Select.Trigger<TPersonOption> variant="select-md" className="w-full" aria-label="Whose time">
                <span className="truncate text-left" title={selectedPeople.map((option) => option.label).join(", ")}>
                  {peopleLabel}
                </span>
              </Select.Trigger>
            </Select>
          </div>
        )}
        {!fixedProjectId && (
          <ProjectSelect
            // several projects at once, with checkboxes (user's request, 4 Dec 2026)
            multiple
            variant="pill-md"
            getValues={getProjects}
            value={projectOptions.filter((project) => pickedProjects.has(project.id))}
            onChange={(ids) => update({ project: ids.length ? ids.join(",") : undefined })}
            placeholder="All projects"
            searchPlaceholder="Search projects"
          />
        )}
        <DateSelect
          variant="pill-md"
          value={fromDate}
          onChange={(date) => update({ from_date: toReportDate(date) })}
          maxDate={toDate ?? undefined}
          placeholder="From date"
          icon={<CalendarOutline />}
          clearable
        />
        <DateSelect
          variant="pill-md"
          value={toDate}
          onChange={(date) => update({ to_date: toReportDate(date) })}
          minDate={fromDate ?? undefined}
          placeholder="To date"
          icon={<CalendarOutline />}
          clearable
        />
        <form
          className="w-56"
          onSubmit={(e) => {
            e.preventDefault();
            update({ search: search.trim() || undefined });
          }}
        >
          <InputGroup size="md">
            <SearchOutline className="ml-2 size-3.5 text-placeholder" />
            <Input
              size="md"
              placeholder="Search numbers, tasks, projects, notes"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onBlur={() => update({ search: search.trim() || undefined })}
            />
          </InputGroup>
        </form>
        {hasFilters && (
          <IconButton
            variant="ghost"
            size="sm"
            icon={<Icon icon={CloseOutline} />}
            aria-label="Clear filters"
            onClick={() => {
              setSearch("");
              setQuery({ person: addressQuery.person, page: 1 });
            }}
          />
        )}
        {data && (
          <span className="ml-auto text-body-xs-medium text-secondary">
            {data.total_count} {data.total_count === 1 ? "entry" : "entries"} ·{" "}
            {formatWorklogDuration(data.total_duration)}
          </span>
        )}
        <Menu>
          <MenuTrigger
            render={
              <Button
                variant="secondary"
                size="md"
                stretch="auto"
                label={selected.length ? `Actions (${selected.length})` : "Actions"}
                icon={<Icon icon={ChevronDownOutline} />}
                iconPosition="end"
              />
            }
          />
          <MenuContent side="bottom" align="end">
            <MenuItem label="Import entries" icon={<Icon icon={UploadOutline} />} onClick={() => setImportOpen(true)} />
            <p className="max-w-60 px-2 py-1.5 text-caption-md-regular text-tertiary">Export Entry: {exportScope}</p>
            <MenuItem
              label="Export to CSV"
              icon={<Icon icon={ExportOutline} />}
              disabled={!data?.total_count}
              onClick={() => exportEntries("csv")}
            />
            <MenuItem
              label="Export to Excel"
              icon={<Icon icon={ExportOutline} />}
              disabled={!data?.total_count}
              onClick={() => exportEntries("xlsx")}
            />
          </MenuContent>
        </Menu>
      </div>

      <ImportTimesheetDialog
        workspaceSlug={workspaceSlug}
        projectId={fixedProjectId}
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          setImportOpen(false);
          // every Time Sheet list (any filters) loads again with the new entries
          void mutate((key) => typeof key === "string" && key.startsWith(`TIMESHEET_${workspaceSlug}_`));
        }}
      />

      {error ? (
        <p className="rounded-md bg-layer-1 px-3 py-2 text-body-xs-regular text-danger-primary">
          {(error as { error?: string })?.error ?? "The time sheet couldn't be loaded."}
        </p>
      ) : !isLoading && data && data.results.length === 0 ? (
        <div className="flex justify-center rounded-lg border-[0.5px] border-subtle py-12">
          <EmptyStateCompact
            title={hasFilters ? "No time entries match these filters" : "No time logged yet"}
            description="Time logged on project tasks (the timer or Log time) shows up here."
            assetKey="project"
            assetClassName="size-16"
            align="center"
          />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border-[0.5px] border-subtle">
          {/* Workplace's list columns; a row opens the entry with every detail of it */}
          <table className="w-full min-w-[1040px] table-fixed text-left">
            <colgroup>
              <col className="w-10" />
              {/* "TIME-BILLING-336717" on one line */}
              <col className="w-[16%]" />
              {/* the project's name, cut short with the whole of it on hover */}
              <col className="w-[22%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
              <col className="w-[9%]" />
              <col className="w-[9%]" />
              {/* Hours type */}
              <col className="w-[10%]" />
              <col />
            </colgroup>
            <thead className="bg-layer-1">
              <tr className="text-body-xs-medium text-secondary">
                <th className="px-3 py-2.5">
                  <Checkbox
                    checked={allPicked}
                    indeterminate={!allPicked && selected.length > 0}
                    disabled={!pageIds.length}
                    aria-label="Select all entries on this page"
                    onCheckedChange={() => setSelected(allPicked ? [] : pageIds)}
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">Timesheet No.</th>
                <th className="px-3 py-2.5 font-medium">Project name</th>
                <th className="px-3 py-2.5 font-medium">Date start</th>
                <th className="px-3 py-2.5 font-medium">Date end</th>
                <th className="px-3 py-2.5 font-medium">Time start</th>
                <th className="px-3 py-2.5 font-medium">Time end</th>
                <th className="px-3 py-2.5 font-medium">Hours type</th>
                <th className="px-3 py-2.5 font-medium">Submitted for</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && !data
                ? Array.from({ length: 6 }).map((_, index) => (
                    // oxlint-disable-next-line react/no-array-index-key
                    <tr key={index} className="border-t-[0.5px] border-subtle">
                      <td colSpan={columns} className="px-3 py-3">
                        <div className="h-4 w-full animate-pulse rounded-sm bg-layer-1" />
                      </td>
                    </tr>
                  ))
                : data?.results.map((entry) => {
                    const dateStart = entry.work_date ? renderFormattedDate(entry.work_date, DATE) : null;
                    // entries logged without times are on their one day, as in the export
                    const dateEnd = entry.ended_at ? renderFormattedDate(entry.ended_at, DATE) : dateStart;
                    return (
                      // the Timesheet No. link opens the entry from the keyboard; a click anywhere on the row does too
                      <tr
                        key={entry.id}
                        onClick={(e) => openEntry(entry.id, e.metaKey || e.ctrlKey)}
                        title={`${entry.project.identifier}-${entry.issue.sequence_id} ${entry.issue.name}`}
                        className="cursor-pointer border-t-[0.5px] border-subtle text-body-xs-regular text-primary hover:bg-layer-transparent-hover"
                      >
                        {/* picking a row for Export Entry doesn't open it */}
                        <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={selected.includes(entry.id)}
                            aria-label={`Select ${entry.timesheet_no || `the entry of ${dateStart ?? ""}`}`}
                            onCheckedChange={() => toggle(entry.id)}
                          />
                        </td>
                        <td className="truncate px-3 py-2.5 whitespace-nowrap" title={entry.timesheet_no}>
                          <Link
                            href={timesheetEntryHref(workspaceSlug, entry.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="text-accent-primary hover:underline"
                          >
                            {entry.timesheet_no || "Open entry"}
                          </Link>
                        </td>
                        <td className="truncate px-3 py-2.5" title={entry.project.name}>
                          {entry.project.name}
                        </td>
                        <td className="px-3 py-2.5">{dateStart ?? "—"}</td>
                        <td className="px-3 py-2.5">{dateEnd ?? "—"}</td>
                        <td className="px-3 py-2.5 text-secondary">
                          {entry.started_at ? renderFormattedTime(entry.started_at, "12-hour") : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-secondary">
                          {entry.ended_at ? renderFormattedTime(entry.ended_at, "12-hour") : "—"}
                        </td>
                        <td
                          className={
                            entry.hours_type === "extra"
                              ? "px-3 py-2.5 text-warning-primary"
                              : "px-3 py-2.5 text-secondary"
                          }
                        >
                          {hoursTypeLabel(entry.hours_type)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <Avatar
                              size="xs"
                              alt={entry.logged_by.display_name}
                              fallback={entry.logged_by.display_name?.[0]?.toUpperCase()}
                              src={getFileURL(entry.logged_by.avatar_url ?? "")}
                            />
                            <span className="truncate">{personName(entry.logged_by)}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      )}

      {data && pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-body-xs-regular text-secondary">
          <span>
            {(page - 1) * PER_PAGE + 1}–{Math.min(page * PER_PAGE, data.total_count)} of {data.total_count}
          </span>
          <IconButton
            variant="ghost"
            size="sm"
            icon={<Icon icon={ChevronLeftOutline} />}
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => update({ page: page - 1 })}
          />
          <IconButton
            variant="ghost"
            size="sm"
            icon={<Icon icon={ChevronRightOutline} />}
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => update({ page: page + 1 })}
          />
        </div>
      )}
    </div>
  );
});
