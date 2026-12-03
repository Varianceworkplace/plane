/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { Menu, MenuCheckboxItem, MenuContent, MenuTrigger } from "@makeplane/propel/components/menu";
import { ChevronDownOutline } from "@makeplane/propel/icons";
import type { TIssueOrderByOptions } from "@plane/types";

/** The orders offered on Projects › Project Tasks; the same ones are under Display › Ordering. */
const SORT_OPTIONS: { key: TIssueOrderByOptions; label: string }[] = [
  { key: "-updated_at", label: "Latest changed" },
  { key: "-created_at", label: "Newest created" },
  { key: "target_date", label: "Due date" },
  { key: "start_date", label: "Start date" },
  { key: "-priority", label: "Priority" },
];

/** "Sort: Latest changed ▾" next to the layout switch: the list's order in one click. */
export function ProjectTasksSort(props: {
  value: TIssueOrderByOptions | undefined;
  onChange: (orderBy: TIssueOrderByOptions) => void;
}) {
  const { value, onChange } = props;
  const current = SORT_OPTIONS.find((option) => option.key === value);
  const [open, setOpen] = useState(false);
  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger
        render={
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            label={`Sort: ${current?.label ?? "Custom"}`}
            icon={<Icon icon={<ChevronDownOutline className="h-3 w-3" />} />}
            iconPosition="end"
          />
        }
      />
      <MenuContent side="bottom" align="end">
        {SORT_OPTIONS.map((option) => (
          <MenuCheckboxItem
            key={option.key}
            label={option.label}
            checked={option.key === value}
            onCheckedChange={() => {
              // one pick sorts and closes the menu
              setOpen(false);
              if (option.key !== value) onChange(option.key);
            }}
          />
        ))}
      </MenuContent>
    </Menu>
  );
}
