/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { ChevronDownOutline } from "@makeplane/propel/icons";
import { PriorityIcon } from "@plane/blocks/icons";
import type { TIssuePriorities } from "@plane/types";
import { COLLECTION_OPERATOR, EIssuesStoreType, LOGICAL_OPERATOR } from "@plane/types";
// hooks
import { useWorkItemFilters } from "@/hooks/store/work-item-filters/use-work-item-filters";

const PRIORITIES: { key: TIssuePriorities; label: string }[] = [
  { key: "urgent", label: "Urgent" },
  { key: "high", label: "High" },
  { key: "medium", label: "Medium" },
  { key: "low", label: "Low" },
  { key: "none", label: "None" },
];

/**
 * Projects › Project Tasks: "Priority ▾" next to Assigned to — tick one or more priorities to see only those tasks.
 * It is the same filter as Filters › Priority (one "priority is any of" condition), so the two always agree, and the
 * tabs, counts and pages follow it (user's request, 3 Dec 2026).
 */
export const ProjectTasksPriorityFilter = observer(function ProjectTasksPriorityFilter(props: { viewId: string }) {
  const { viewId } = props;
  const { getFilter } = useWorkItemFilters();
  const filter = getFilter(EIssuesStoreType.GLOBAL, viewId);
  if (!filter) return null;

  // read from the tracked list of conditions (the find helpers are actions, so the button wouldn't update)
  const condition = filter.allConditionsForDisplay.find(
    (item) => item.property === "priority" && item.operator === COLLECTION_OPERATOR.IN
  );
  const rawValue = condition?.value;
  const selected = (Array.isArray(rawValue) ? rawValue : rawValue ? [rawValue] : []) as TIssuePriorities[];

  const setSelected = (next: TIssuePriorities[]) => {
    // an empty choice removes the condition (updateConditionValue does that for an empty value)
    if (condition) filter.updateConditionValue(condition.id, next);
    else if (next.length)
      filter.addCondition(
        LOGICAL_OPERATOR.AND,
        { property: "priority", operator: COLLECTION_OPERATOR.IN, value: next },
        false
      );
  };
  const toggle = (priority: TIssuePriorities) =>
    setSelected(selected.includes(priority) ? selected.filter((p) => p !== priority) : [...selected, priority]);

  const label =
    selected.length === 0
      ? "Priority"
      : selected.length === 1
        ? `Priority: ${PRIORITIES.find((p) => p.key === selected[0])?.label ?? selected[0]}`
        : `Priority: ${selected.length} selected`;

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            label={label}
            icon={<Icon icon={<ChevronDownOutline className="h-3 w-3" />} />}
            iconPosition="end"
          />
        }
      />
      <MenuContent side="bottom" align="start">
        {PRIORITIES.map((priority) => (
          <MenuCheckboxItem
            key={priority.key}
            label={priority.label}
            icon={<PriorityIcon priority={priority.key} />}
            checked={selected.includes(priority.key)}
            onCheckedChange={() => toggle(priority.key)}
          />
        ))}
        {selected.length > 0 && <MenuItem label="Clear" onClick={() => setSelected([])} />}
      </MenuContent>
    </Menu>
  );
});
