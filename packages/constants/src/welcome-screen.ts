/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TWelcomeScreenDesign } from "@plane/types";

export type TWelcomeScreenDesignOption = {
  key: TWelcomeScreenDesign;
  i18n_name: string;
  i18n_description: string;
};

/** The welcome screens a workspace admin can pick, in the order Settings › Welcome screen lists them. */
export const WELCOME_SCREEN_DESIGNS: TWelcomeScreenDesignOption[] = [
  {
    key: "sunrise",
    i18n_name: "workspace_settings.settings.welcome_screen.designs.sunrise.name",
    i18n_description: "workspace_settings.settings.welcome_screen.designs.sunrise.description",
  },
  {
    key: "aurora",
    i18n_name: "workspace_settings.settings.welcome_screen.designs.aurora.name",
    i18n_description: "workspace_settings.settings.welcome_screen.designs.aurora.description",
  },
  {
    key: "golden-lake",
    i18n_name: "workspace_settings.settings.welcome_screen.designs.golden_lake.name",
    i18n_description: "workspace_settings.settings.welcome_screen.designs.golden_lake.description",
  },
  {
    key: "city-morning",
    i18n_name: "workspace_settings.settings.welcome_screen.designs.city_morning.name",
    i18n_description: "workspace_settings.settings.welcome_screen.designs.city_morning.description",
  },
];

export const WELCOME_SCREEN_DESIGN_KEYS: TWelcomeScreenDesign[] = WELCOME_SCREEN_DESIGNS.map((design) => design.key);

export const isWelcomeScreenDesign = (value: unknown): value is TWelcomeScreenDesign =>
  typeof value === "string" && (WELCOME_SCREEN_DESIGN_KEYS as string[]).includes(value);
