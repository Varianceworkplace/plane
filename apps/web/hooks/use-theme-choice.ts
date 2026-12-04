/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useState } from "react";
import { useTheme } from "next-themes";
// plane imports
import { setToast } from "@plane/blocks/toast";
import { applyCustomTheme } from "@plane/utils";
// components
import { fadeToTheme } from "@/components/core/theme/auto-theme-controller";
// hooks
import { useUserProfile } from "@/hooks/store/user";
// lib
import { AUTO_THEME, THEME_MODE_EVENT, getThemeMode, setThemeMode } from "@/lib/theme/auto-theme";

/**
 * The person's theme choice (Auto, Light, Dark, ...) and a way to change it, for every place that offers it
 * (Profile › Appearance, the profile menu, Ctrl/Cmd+K). The change shows at once with a short fade, no reload (only
 * the custom theme reloads, to apply its colours everywhere), and is saved to their profile, so it follows them to
 * other browsers.
 */
export const useThemeChoice = () => {
  const { setTheme } = useTheme();
  const { data: userProfile, updateUserTheme } = useUserProfile();
  const [mode, setMode] = useState<string>(() => getThemeMode());

  useEffect(() => {
    const sync = () => setMode(getThemeMode());
    window.addEventListener(THEME_MODE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(THEME_MODE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const choose = useCallback(
    async (value: string) => {
      const next = value || AUTO_THEME;
      // Auto: AutoThemeController picks light or dark for this moment as soon as the mode changes
      setThemeMode(next);
      if (next !== AUTO_THEME) fadeToTheme(setTheme, next);
      if (
        next === "custom" &&
        userProfile?.theme?.primary &&
        userProfile?.theme?.background &&
        userProfile?.theme?.darkPalette !== undefined
      ) {
        applyCustomTheme(
          userProfile.theme.primary,
          userProfile.theme.background,
          userProfile.theme.darkPalette ? "dark" : "light"
        );
      }
      try {
        await updateUserTheme({ theme: next });
        if (next === "custom") window.location.reload();
      } catch {
        setToast({
          type: "error",
          title: "Theme not saved",
          message: "It applies in this browser for now. Please try again to keep it on your other devices.",
        });
      }
    },
    [setTheme, updateUserTheme, userProfile?.theme]
  );

  return { mode, choose };
};
