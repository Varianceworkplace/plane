/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
// lib
import { AUTO_THEME, THEME_MODE_EVENT, autoThemeNow, getThemeMode } from "@/lib/theme/auto-theme";

// how often to check anyway: a sleeping laptop or a throttled background tab can miss the exact moment
const CHECK_EVERY_MS = 5 * 60 * 1000;
const FADE_MS = 600;

/** Changes the theme with a short colour fade, so a switch at sunrise or sunset isn't a jolt. */
export const fadeToTheme = (setTheme: (theme: string) => void, theme: string) => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!reduceMotion) root.classList.add("variance-theme-fade");
  setTheme(theme);
  if (!reduceMotion) window.setTimeout(() => root.classList.remove("variance-theme-fade"), FADE_MS + 100);
};

/**
 * Auto theme (lib/theme/auto-theme.ts): while the person's choice is Auto, keeps the theme light between sunrise and
 * sunset and dark otherwise, switching at the moment without a reload. Anything else they chose is left alone.
 */
export function AutoThemeController() {
  const { setTheme, theme } = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const firstRun = useRef(true);

  useEffect(() => {
    let timer: number | undefined;

    const apply = () => {
      window.clearTimeout(timer);
      if (getThemeMode() !== AUTO_THEME) return;
      const now = autoThemeNow();
      if (!now) return;
      if (themeRef.current !== now.theme) {
        // the first time on a page: no fade, the page is just appearing
        if (firstRun.current) setTheme(now.theme);
        else fadeToTheme(setTheme, now.theme);
      }
      firstRun.current = false;
      // at the next sunrise or sunset (a second after, so it's past), or sooner to check again
      const wait = Math.min(Math.max(now.nextChangeAt.valueOf() - Date.now() + 1000, 1000), CHECK_EVERY_MS);
      timer = window.setTimeout(apply, wait);
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") apply();
    };
    // another tab changed the choice or the location
    const onStorage = (event: StorageEvent) => {
      if (event.key?.startsWith("variance_theme_")) apply();
    };

    apply();
    window.addEventListener(THEME_MODE_EVENT, apply);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", apply);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(THEME_MODE_EVENT, apply);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", apply);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [setTheme]);

  return null;
}
