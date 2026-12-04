/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { cn } from "@plane/utils";

type TSidebarPropertyListItemProps = {
  icon: React.FC<{ className?: string }>;
  label: string;
  children: ReactNode;
  appendElement?: ReactNode;
  childrenClassName?: string;
};

export function SidebarPropertyListItem(props: TSidebarPropertyListItemProps) {
  const { icon: Icon, label, children, appendElement, childrenClassName } = props;

  return (
    <div className="flex items-start gap-2">
      <div className="flex h-7.5 w-30 shrink-0 items-center gap-1.5 text-body-xs-regular text-tertiary">
        <Icon className="size-4 shrink-0" />
        <span>{label}</span>
        {appendElement}
      </div>
      <div className={cn("flex grow flex-wrap items-center gap-1", childrenClassName)}>{children}</div>
    </div>
  );
}

/**
 * One property as a tile (label above its value) for a grid of properties: the work item's side panel and pop-up view
 * (user's request, 4 Dec 2026). Same props as SidebarPropertyListItem, so a list can switch between the two.
 */
export function PropertyTile(props: TSidebarPropertyListItemProps) {
  const { icon: Icon, label, children, appendElement, childrenClassName } = props;
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border-[0.5px] border-subtle bg-surface-1 px-3 pt-2 pb-1.5">
      <div className="flex items-center gap-1.5 text-caption-md-medium text-tertiary">
        <Icon className="size-3.5 shrink-0" />
        <span className="truncate">{label}</span>
        {appendElement}
      </div>
      {/* the controls are ghost buttons with their own padding: pulled back so their text lines up with the label */}
      <div className={cn("-mx-2 flex min-w-0 flex-wrap items-center gap-1", childrenClassName)}>{children}</div>
    </div>
  );
}

/** The grid PropertyTiles sit in (.variance-tile-grid in globals.css): as many 200px-wide columns as fit. */
export const PROPERTY_TILE_GRID = "variance-tile-grid";
