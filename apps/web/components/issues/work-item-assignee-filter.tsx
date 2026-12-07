/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { useParams } from "next/navigation";
import useSWR from "swr";
// components
import { MemberSelect } from "@/components/dropdowns/member/member-select";
// lib
import { useOnWorkItemSaved } from "@/lib/work-item-events";
// services
import { AccessControlService } from "@/services/access-control.service";

const accessControlService = new AccessControlService();

type TWorkItemAssigneeFilterProps = {
  /** the people the list is narrowed to now (kept in its filter store); empty: everyone */
  value: string[];
  /** the new choice; an empty list clears the filter */
  onChange: (memberIds: string[]) => void;
};

/**
 * The assignee filter of Projects › Project Tasks: only the tasks assigned to one of the people picked (workspace
 * members, by full name). Which tasks a person can see at all still follows their access rules.
 *
 * It offers only the people whose tasks the person can see (user's request, 7 Dec 2026): a Junior sees just their own
 * tasks, so it isn't shown; once they give a task they created to someone, it appears with that person. Seniors and
 * PMs get their team's people, HR and admins everyone.
 */
export function WorkItemAssigneeFilter(props: TWorkItemAssigneeFilterProps) {
  const { value, onChange } = props;
  const { workspaceSlug } = useParams();
  const slug = workspaceSlug?.toString() ?? "";
  const { data, mutate } = useSWR(slug ? `TASK_FILTER_PEOPLE_${slug}` : null, () =>
    accessControlService.taskPeople(slug)
  );
  // a task given to someone just now: offer them at once
  useOnWorkItemSaved(() => void mutate());

  // a choice kept from before of someone they can't pick: dropped, so a hidden filter never narrows the list
  const allowed = data?.people;
  useEffect(() => {
    if (!allowed) return;
    const kept = value.filter((id) => allowed.includes(id));
    if (kept.length !== value.length) onChange(kept);
  }, [allowed, value, onChange]);

  // not known yet, or nobody but themselves: nothing to choose from
  if (!data || (data.people !== null && data.people.length <= 1)) return null;
  return (
    <MemberSelect
      multiple
      testId="work-item-assignee-filter"
      activeOnly
      value={value}
      onChange={onChange}
      memberIds={data.people ?? undefined}
      variant="pill-md"
      placeholder="Assignee"
      tooltip={{ heading: "Assigned to", emptyContent: "Everyone" }}
    />
  );
}
