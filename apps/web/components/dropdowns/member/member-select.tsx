/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useMemo } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { MemberSelect as MemberSelectBlock } from "@plane/blocks/property-select";
import type { MemberOption, MemberSelectVariant } from "@plane/blocks/property-select";
import type { SelectPaginationParams, SelectTooltip, SelectTooltipOverride } from "@plane/blocks/select";
import { useTranslation } from "@plane/i18n";
import type { TPaginatedResponse } from "@plane/types";
import { getFileURL } from "@plane/utils";
// components
import { useTeamOptions } from "@/components/access-control/team-assignment";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser } from "@/hooks/store/user";

// team options share the list with people: their ids carry this prefix
const TEAM_PREFIX = "team:";
const teamIdOf = (id: string) => (id.startsWith(TEAM_PREFIX) ? id.slice(TEAM_PREFIX.length) : undefined);

type MemberSelectWebCommonProps = {
  /** value-agnostic e2e selector — forwarded to the block's trigger as data-testid */
  testId?: string;
  /** Project whose members are offered. Omit it for the workspace roster. */
  projectId?: string;
  /**
   * A bounded, explicit set of member ids to offer instead of the project / workspace roster,
   * client-filtered by the search box.
   */
  memberIds?: string[];
  /** Ids to hide from the options even though they're in scope (e.g. members picked in sibling rows). */
  excludeIds?: string[];
  /** Only active people: suspended workspace members aren't offered (one already picked stays, so it can be
   * unticked). For filters such as Assigned to. */
  activeOnly?: boolean;
  variant: MemberSelectVariant;
  /** Override the variant's default text-label visibility (avatars stay regardless). */
  showLabel?: boolean;
  /** Pins a "clear" row to the top of the list. Single-select only. */
  clearable?: boolean;
  /** Label shown for the "clear" row. Defaults to the placeholder or "No assignee". Single-select only. */
  clearLabel?: string;
  disabled?: boolean;
  placeholder?: string;
  onClose?: () => void;
  className?: string;
  tooltip?: SelectTooltip;
  /** Tab order of the trigger, for forms that sequence focus explicitly (`ETabIndices`). */
  tabIndex?: number;
  /**
   * Assigned to a team or a person (a work item's or a project's): the workspace's teams are offered after the people,
   * and it holds people or one team. Picking a team calls this `onChange` (the caller clears the people with it);
   * picking a person while a team is selected calls the main `onChange` (the caller clears the team with it);
   * unpicking the team calls this `onChange(null)`.
   */
  assigneeTeam?: { value: string | null | undefined; onChange: (teamId: string | null) => void };
};

export type MemberSelectWebProps = MemberSelectWebCommonProps &
  (
    | { multiple: true; value: string[]; onChange: (ids: string[]) => void }
    | { multiple?: false; value: string | null | undefined; onChange: (id: string) => void }
  );

/**
 * Web binding for the presentational `MemberSelect` block. Offers the project roster (guests
 * excluded) when `projectId` is set, the workspace roster otherwise, or an explicit `memberIds` set —
 * fetched on first open when the project roster is not loaded yet — and resolves the selected id(s)
 * into `MemberOption`s for the trigger.
 *
 * CE change: EE sources a paginated members "lite" resource with server-side scopes (`scope`,
 * `teamspaceId`, `scopedProjectIds`, `getPage`); CE reads the member store and serves one page,
 * filtering the search client-side. Suspended workspace members are listed as disabled rows with a
 * "Suspended" badge, as the legacy CE dropdown did (a selected one stays enabled so it can still be
 * removed, and the trigger keeps showing it).
 */
export const MemberSelect = observer(function MemberSelect(props: MemberSelectWebProps) {
  const {
    projectId,
    memberIds,
    excludeIds,
    activeOnly = false,
    variant,
    showLabel,
    clearable,
    clearLabel,
    disabled,
    placeholder,
    onClose,
    className,
    tooltip,
    testId,
    tabIndex,
    assigneeTeam,
  } = props;
  // router params
  const { workspaceSlug } = useParams();
  const slug = workspaceSlug?.toString();
  // teams, only for an Assigned to that takes one
  const { teams, getTeam } = useTeamOptions(assigneeTeam ? slug : undefined);
  // store hooks
  const {
    getUserDetails,
    project: { getProjectMemberIds, fetchProjectMembers },
    workspace: { workspaceMemberIds, isUserSuspended, getWorkspaceMemberDetails },
  } = useMember();
  const { data: currentUser } = useUser();
  // translation
  const { t } = useTranslation();
  const resolvedTooltip = useMemo<SelectTooltipOverride | undefined>(() => {
    if (!tooltip) return undefined;
    const override = typeof tooltip === "object" ? tooltip : undefined;
    return {
      heading: override?.heading ?? t("common.members"),
      emptyContent: override?.emptyContent ?? t("common.none"),
    };
  }, [tooltip, t]);
  // Assigned to (a work item's or a project's: the pickers that also offer teams) lists every active person in the
  // workspace, not only the project's members: someone outside the project joins it when they're assigned (user's
  // request, 3 Dec 2026). Suspended people and workspace guests aren't offered.
  const anyActivePerson = !!assigneeTeam;
  const onlyActive = activeOnly || anyActivePerson;
  const excludeSet = useMemo(() => (excludeIds?.length ? new Set(excludeIds) : undefined), [excludeIds]);
  const youLabel = t("you");

  // Resolves an id to a MemberOption — the current user carries a "(You)" suffix everywhere it is
  // shown: trigger label, option rows and read-only display. `name` keeps the plain name for the avatar.
  const toOption = useCallback(
    (id: string): MemberOption => {
      const member = getUserDetails(id);
      // people by their first and last name (the username only when the profile has none), as in Reports
      const name = `${member?.first_name ?? ""} ${member?.last_name ?? ""}`.trim() || member?.display_name || "";
      return {
        id,
        display_name: id === currentUser?.id ? `${name} (${youLabel})` : name,
        name,
        avatar_url: getFileURL(member?.avatar_url ?? ""),
        suspended: !!slug && isUserSuspended(id, slug),
      };
    },
    [getUserDetails, currentUser?.id, youLabel, slug, isUserSuspended]
  );

  const toTeamOption = useCallback(
    (teamId: string): MemberOption => {
      const name = getTeam(teamId)?.name ?? "Team";
      // shown with the group icon instead of an avatar
      return { id: `${TEAM_PREFIX}${teamId}`, display_name: name, name, isGroup: true };
    },
    [getTeam]
  );
  const selectedTeamId = assigneeTeam?.value || undefined;

  const getValues = useCallback(
    async ({ search }: SelectPaginationParams): Promise<TPaginatedResponse<MemberOption[]>> => {
      let rosterIds =
        memberIds ??
        (anyActivePerson
          ? workspaceMemberIds?.filter((id) => (getWorkspaceMemberDetails(id)?.role ?? 0) >= 15)
          : projectId
            ? getProjectMemberIds(projectId, false)
            : workspaceMemberIds);
      if (!rosterIds && !memberIds && !anyActivePerson && projectId && slug) {
        await fetchProjectMembers(slug, projectId);
        rosterIds = getProjectMemberIds(projectId, false);
      }
      const query = search?.trim().toLowerCase();
      const results: MemberOption[] = [];
      for (const id of rosterIds ?? []) {
        const member = getUserDetails(id);
        if (!member) continue;
        const searchText = `${member.display_name} ${member.first_name} ${member.last_name}`.toLowerCase();
        if (query && !searchText.includes(query)) continue;
        // Legacy CE ordering: the current user leads the roster (the block then pins the selected ones).
        if (id === currentUser?.id) results.unshift(toOption(id));
        else results.push(toOption(id));
      }
      // then the teams, whoever is in the project
      if (assigneeTeam)
        for (const team of teams ?? [])
          if (!query || team.name.toLowerCase().includes(query)) results.push(toTeamOption(team.id));
      return { results, next_page_results: false };
    },
    [
      assigneeTeam,
      teams,
      toTeamOption,
      memberIds,
      anyActivePerson,
      getWorkspaceMemberDetails,
      projectId,
      slug,
      workspaceMemberIds,
      getProjectMemberIds,
      fetchProjectMembers,
      getUserDetails,
      toOption,
      currentUser?.id,
    ]
  );

  const selectedIds = props.multiple ? props.value : props.value ? [props.value] : [];
  const selectedKey = selectedIds.join(",");
  const filterOption = useCallback(
    (option: MemberOption) =>
      !excludeSet?.has(option.id) && !(onlyActive && option.suspended && !selectedKey.split(",").includes(option.id)),
    [excludeSet, onlyActive, selectedKey]
  );

  if (props.multiple) {
    const { onChange } = props;
    const handleChange = (ids: string[]) => {
      const people = ids.filter((id) => !teamIdOf(id));
      const pickedTeam = ids.map(teamIdOf).find((teamId) => teamId && teamId !== selectedTeamId);
      if (assigneeTeam && pickedTeam) assigneeTeam.onChange(pickedTeam);
      else if (assigneeTeam && selectedTeamId && !people.length) {
        if (!ids.length) assigneeTeam.onChange(null);
      } else onChange(people);
    };
    return (
      <MemberSelectBlock
        multiple
        testId={testId}
        getValues={getValues}
        // Resolved in the observer render so MobX re-renders once the members load.
        value={selectedTeamId ? [toTeamOption(selectedTeamId)] : props.value.map(toOption)}
        onChange={handleChange}
        variant={variant}
        showLabel={showLabel}
        disabled={disabled}
        placeholder={placeholder}
        onClose={onClose}
        className={className}
        tooltip={resolvedTooltip}
        filterOption={excludeSet || onlyActive ? filterOption : undefined}
        tabIndex={tabIndex}
      />
    );
  }
  const { onChange } = props;
  const handleChange = (id: string) => {
    const pickedTeam = teamIdOf(id);
    if (assigneeTeam && pickedTeam) assigneeTeam.onChange(pickedTeam);
    else if (assigneeTeam && selectedTeamId && !id) assigneeTeam.onChange(null);
    else onChange(id);
  };
  return (
    <MemberSelectBlock
      multiple={false}
      testId={testId}
      getValues={getValues}
      value={selectedTeamId ? toTeamOption(selectedTeamId) : props.value ? toOption(props.value) : null}
      onChange={handleChange}
      variant={variant}
      showLabel={showLabel}
      clearable={clearable}
      clearLabel={clearLabel}
      disabled={disabled}
      placeholder={placeholder}
      onClose={onClose}
      className={className}
      tooltip={resolvedTooltip}
      filterOption={excludeSet || onlyActive ? filterOption : undefined}
      tabIndex={tabIndex}
    />
  );
});
