/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
// components
import { AutoThemeStatus } from "@/components/core/theme/auto-theme-status";
import { CustomThemeSelector } from "@/components/core/theme/custom-theme-selector";
import { ThemeSwitch } from "@/components/core/theme/theme-switch";
import { SettingsControlItem } from "@/components/settings/control-item";
// hooks
import { useUserProfile } from "@/hooks/store/user";
import { useThemeChoice } from "@/hooks/use-theme-choice";
// lib
import { AUTO_THEME } from "@/lib/theme/auto-theme";
import { themeOptionFor } from "@/lib/theme/theme-options";

export const ThemeSwitcher = observer(function ThemeSwitcher(props: {
  option: {
    id: string;
    title: string;
    description: string;
  };
}) {
  // store hooks
  const { data: userProfile } = useUserProfile();
  // theme: Auto (light from sunrise, dark from sunset) unless the person chose another
  const { mode, choose } = useThemeChoice();
  // translation
  const { t } = useTranslation();

  if (!userProfile) return null;

  return (
    <>
      <SettingsControlItem
        title={t(props.option.title)}
        description={t(props.option.description)}
        control={
          <ThemeSwitch
            value={themeOptionFor(mode)}
            onChange={(themeOption) => {
              void choose(themeOption.value);
            }}
          />
        }
      />
      {mode === AUTO_THEME && <AutoThemeStatus />}
      {mode === "custom" && <CustomThemeSelector />}
    </>
  );
});
