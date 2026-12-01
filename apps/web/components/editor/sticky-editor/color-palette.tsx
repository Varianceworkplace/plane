/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Check } from "lucide-react";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { TSticky } from "@plane/types";
import { cn } from "@plane/utils";

export type TStickyColor = {
  key: string;
  label: string;
  backgroundColor: string;
};

/**
 * Sticky background colours, in the order the picker shows them. Every colour has a light and a dark version (the
 * editor's eight in @plane/editor styles, yellow, lime and sand in styles/globals.css), so the note's text stays
 * readable in both themes.
 */
export const STICKY_COLORS_LIST: TStickyColor[] = [
  { key: "yellow", label: "Yellow", backgroundColor: "var(--sticky-yellow-background)" },
  { key: "orange", label: "Orange", backgroundColor: "var(--editor-colors-orange-background)" },
  { key: "peach", label: "Peach", backgroundColor: "var(--editor-colors-peach-background)" },
  { key: "pink", label: "Pink", backgroundColor: "var(--editor-colors-pink-background)" },
  { key: "purple", label: "Purple", backgroundColor: "var(--editor-colors-purple-background)" },
  { key: "dark-blue", label: "Blue", backgroundColor: "var(--editor-colors-dark-blue-background)" },
  { key: "light-blue", label: "Sky", backgroundColor: "var(--editor-colors-light-blue-background)" },
  { key: "green", label: "Green", backgroundColor: "var(--editor-colors-green-background)" },
  { key: "lime", label: "Lime", backgroundColor: "var(--sticky-lime-background)" },
  { key: "sand", label: "Sand", backgroundColor: "var(--sticky-sand-background)" },
  { key: "gray", label: "Gray", backgroundColor: "var(--editor-colors-gray-background)" },
];

/** A sticky with no colour, or one this list doesn't know, shows gray (as before). */
export const DEFAULT_STICKY_COLOR = "gray";

export const getStickyColor = (key: string | null | undefined): TStickyColor =>
  STICKY_COLORS_LIST.find((color) => color.key === key) ??
  STICKY_COLORS_LIST.find((color) => color.key === DEFAULT_STICKY_COLOR) ??
  STICKY_COLORS_LIST[0];

type TSwatchesProps = {
  /** the colour picked now */
  current: string | null | undefined;
  onPick: (key: string) => void;
  className?: string;
};

/** The colour swatches: a tick marks the current one, its name shows on hover. */
export function StickyColorSwatches(props: TSwatchesProps) {
  const { current, onPick, className } = props;
  const currentKey = getStickyColor(current).key;
  return (
    <div className={cn("grid grid-cols-4 gap-2", className)} role="radiogroup" aria-label="Background colour">
      {STICKY_COLORS_LIST.map((color) => {
        const isSelected = color.key === currentKey;
        return (
          <Tooltip key={color.key} label={color.label}>
            <button
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={color.label}
              onClick={() => onPick(color.key)}
              className={cn(
                "grid size-6 place-items-center rounded-md border border-strong text-primary transition-transform duration-150 hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-strong",
                { "ring-2 ring-accent-strong": isSelected }
              )}
              style={{ backgroundColor: color.backgroundColor }}
            >
              {isSelected && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

type TProps = {
  current: string | null | undefined;
  handleUpdate: (data: Partial<TSticky>) => Promise<void>;
  onPicked?: () => void;
};

export function ColorPalette(props: TProps) {
  const { current, handleUpdate, onPicked } = props;
  return (
    <div className="absolute bottom-full left-0 z-20 mb-2 rounded-lg border border-subtle bg-surface-1 p-3 shadow-raised-200">
      <div className="mb-2 text-12 font-medium text-tertiary">Background colour</div>
      <StickyColorSwatches
        current={current}
        onPick={(key) => {
          void handleUpdate({ background_color: key });
          onPicked?.();
        }}
      />
    </div>
  );
}
