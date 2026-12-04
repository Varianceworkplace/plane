/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { I_THEME_OPTION } from "@plane/constants";
import { THEME_OPTIONS } from "@plane/constants";
// local
import { AUTO_THEME } from "./auto-theme";

/** Auto: light from sunrise, dark from sunset (lib/theme/auto-theme.ts); half light, half dark. */
export const AUTO_THEME_OPTION: I_THEME_OPTION = {
  key: "auto_sunrise_sunset",
  value: AUTO_THEME,
  i18n_label: "auto_sunrise_sunset",
  type: "light",
  icon: {
    border: "#8A8F98",
    color1: "#FAFAFA",
    color2: "#191B1B",
  },
};

/** The themes a person can choose: Auto (the default) first, then the others. */
export const VARIANCE_THEME_OPTIONS: I_THEME_OPTION[] = [AUTO_THEME_OPTION, ...THEME_OPTIONS];

/** The option for a saved theme; nothing saved is Auto. */
export const themeOptionFor = (value: string | undefined) =>
  VARIANCE_THEME_OPTIONS.find((option) => option.value === (value || AUTO_THEME)) ?? AUTO_THEME_OPTION;
