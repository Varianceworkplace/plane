/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { cn } from "@plane/utils";
// hooks
import { useThemeChoice } from "@/hooks/use-theme-choice";
// lib
import { AUTO_THEME } from "@/lib/theme/auto-theme";

const CHOICES = [
  { value: AUTO_THEME, label: "Auto", title: "Light from sunrise, dark from sunset" },
  { value: "light", label: "Light", title: "Always light" },
  { value: "dark", label: "Dark", title: "Always dark" },
];

/** The profile menu's theme switch: Auto (sunrise and sunset), Light or Dark at one click. */
export function ThemeQuickSwitch() {
  const { mode, choose } = useThemeChoice();
  return (
    <div className="flex flex-col gap-1.5 px-2">
      <span className="text-caption-md-medium text-tertiary">Theme</span>
      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-0.5 rounded-md bg-layer-2 p-0.5">
        {CHOICES.map((choice) => {
          const active = mode === choice.value;
          return (
            <button
              key={choice.value}
              type="button"
              role="radio"
              aria-checked={active}
              title={choice.title}
              onClick={() => {
                if (!active) void choose(choice.value);
              }}
              className={cn(
                "rounded-sm px-2 py-1 text-body-xs-medium transition-colors",
                active ? "bg-surface-1 text-primary shadow-raised-100" : "text-tertiary hover:text-primary"
              )}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
