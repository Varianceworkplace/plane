/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// components
import { MemberSelect } from "@/components/dropdowns/member/member-select";

type TWorkItemAssigneeFilterProps = {
  /** the people the list is narrowed to now (kept in its filter store); empty: everyone */
  value: string[];
  /** the new choice; an empty list clears the filter */
  onChange: (memberIds: string[]) => void;
};

/**
 * The assignee filter of Projects › Project Tasks: only the tasks assigned to one of the people picked (workspace
 * members, by full name). Which tasks a person can see at all still follows their access rules.
 */
export function WorkItemAssigneeFilter(props: TWorkItemAssigneeFilterProps) {
  const { value, onChange } = props;
  return (
    <MemberSelect
      multiple
      testId="work-item-assignee-filter"
      activeOnly
      value={value}
      onChange={onChange}
      variant="pill-md"
      placeholder="Assignee"
      tooltip={{ heading: "Assigned to", emptyContent: "Everyone" }}
    />
  );
}
