/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@makeplane/propel/components/menu";
import { FilterOutline } from "@makeplane/propel/icons";
// components
import { STICKY_COLORS_LIST } from "@/components/editor/sticky-editor/color-palette";
// hooks
import { useSticky } from "@/hooks/use-stickies";

/** Shows only the stickies of the colours ticked here (for people who colour-code their notes). */
export const StickyColorFilter = observer(function StickyColorFilter() {
  // router
  const { workspaceSlug } = useParams();
  // store hooks
  const { colorFilter, updateColorFilter, fetchWorkspaceStickies } = useSticky();
  const activeCount = colorFilter.length;

  const apply = (colors: string[]) => {
    updateColorFilter(colors);
    if (workspaceSlug) void fetchWorkspaceStickies(workspaceSlug.toString());
  };

  // leaving the page clears the filter, so Home and the stickies window show every sticky again
  useEffect(
    () => () => {
      updateColorFilter([]);
    },
    [updateColorFilter]
  );

  return (
    <span className="relative my-auto mr-2 flex">
      <Menu>
        <MenuTrigger
          render={
            <IconButton
              variant={activeCount ? "secondary" : "ghost"}
              size="md"
              icon={<Icon icon={FilterOutline} />}
              aria-label={activeCount ? `Filter by colour (${activeCount} picked)` : "Filter by colour"}
            />
          }
        />
        <MenuContent side="bottom" align="end">
          {STICKY_COLORS_LIST.map((color) => (
            <MenuCheckboxItem
              key={color.key}
              label={color.label}
              checked={colorFilter.includes(color.key)}
              onCheckedChange={(checked) =>
                apply(checked ? [...colorFilter, color.key] : colorFilter.filter((key) => key !== color.key))
              }
              icon={
                <span
                  className="block size-3.5 rounded-sm border border-strong"
                  style={{ backgroundColor: color.backgroundColor }}
                  aria-hidden
                />
              }
            />
          ))}
          {activeCount > 0 && (
            <>
              <MenuSeparator />
              <MenuItem label="Show all colours" onClick={() => apply([])} />
            </>
          )}
        </MenuContent>
      </Menu>
      {activeCount > 0 && (
        <span
          className="pointer-events-none absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-accent-primary text-10 font-semibold text-on-color"
          aria-hidden
        >
          {activeCount}
        </span>
      )}
    </span>
  );
});
