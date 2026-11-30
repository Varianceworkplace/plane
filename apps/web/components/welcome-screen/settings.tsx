/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { WELCOME_SCREEN_DESIGNS } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import { WelcomeScreen, WelcomeScreenThumbnail } from "@plane/blocks/welcome-screen";
import type { TWelcomeScreenDesign } from "@plane/types";
import { cn } from "@plane/utils";
// assets
import VarianceMarkImage from "@/app/assets/logos/variance-mark.png?url";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUser } from "@/hooks/store/user";

type TChoice = TWelcomeScreenDesign | "";

const I18N = "workspace_settings.settings.welcome_screen";

type TOptionCardProps = {
  value: TChoice;
  name: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  inUseLabel: string;
  onChoose: (value: TChoice) => void;
  thumbnail: React.ReactNode;
  footer?: React.ReactNode;
};

function OptionCard(props: TOptionCardProps) {
  const { value, name, description, checked, disabled, inUseLabel, onChoose, thumbnail, footer } = props;
  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border bg-surface-1 transition-colors",
        checked ? "border-accent-strong ring-1 ring-accent-strong" : "border-subtle hover:border-strong"
      )}
    >
      <label className={cn("flex flex-1 flex-col gap-3 p-3", disabled ? "cursor-wait" : "cursor-pointer")}>
        <input
          type="radio"
          name="welcome-screen-design"
          value={value || "none"}
          checked={checked}
          disabled={disabled}
          onChange={() => onChoose(value)}
          className="peer sr-only"
        />
        <span className="block rounded-md peer-focus-visible:ring-2 peer-focus-visible:ring-accent-strong peer-focus-visible:ring-offset-2">
          {thumbnail}
        </span>
        <span className="flex items-center justify-between gap-2">
          <span className="text-body-sm-medium text-primary">{name}</span>
          {checked && (
            <span className="rounded-sm bg-accent-subtle px-1.5 py-0.5 text-caption-md-medium text-accent-primary">
              {inUseLabel}
            </span>
          )}
        </span>
        <span className="text-body-xs-regular text-tertiary">{description}</span>
      </label>
      {footer && <div className="px-3 pb-3">{footer}</div>}
    </div>
  );
}

/**
 * Settings › Welcome screen: a workspace admin picks the animated welcome everyone sees after signing in, or none.
 * The choice is saved on the workspace (the welcome-screen API), so it applies to every member on every device.
 */
export const WelcomeScreenSettings = observer(function WelcomeScreenSettings({
  workspaceSlug,
}: {
  workspaceSlug: string;
}) {
  const { t } = useTranslation();
  const { currentWorkspace, updateWelcomeScreenDesign } = useWorkspace();
  const { data: currentUser } = useUser();
  const [saving, setSaving] = useState<TChoice | null>(null);
  const [previewing, setPreviewing] = useState<TWelcomeScreenDesign | null>(null);
  // derived values
  const saved: TChoice = currentWorkspace?.welcome_screen_design || "";
  const selected = saving ?? saved;
  const nameOf = (value: TChoice) => {
    const option = WELCOME_SCREEN_DESIGNS.find((design) => design.key === value);
    return option ? t(option.i18n_name) : t(`${I18N}.none.name`);
  };

  const choose = async (value: TChoice) => {
    if (saving !== null || value === saved) return;
    setSaving(value);
    try {
      await updateWelcomeScreenDesign(workspaceSlug, value || null);
      setToast({
        type: "success",
        title: t(value ? `${I18N}.toast.saved_title` : `${I18N}.toast.off_title`),
        message: t(value ? `${I18N}.toast.saved_message` : `${I18N}.toast.off_message`, { name: nameOf(value) }),
      });
    } catch {
      setToast({ type: "error", title: t(`${I18N}.toast.error_title`), message: t(`${I18N}.toast.error_message`) });
    } finally {
      setSaving(null);
    }
  };

  return (
    <>
      <div
        role="radiogroup"
        aria-label={t(`${I18N}.heading`)}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        <OptionCard
          value=""
          name={t(`${I18N}.none.name`)}
          description={t(`${I18N}.none.description`)}
          checked={selected === ""}
          disabled={saving !== null}
          inUseLabel={t(`${I18N}.in_use`)}
          onChoose={(value) => void choose(value)}
          thumbnail={
            <span
              aria-hidden="true"
              className="flex aspect-[16/10] w-full items-center justify-center rounded-[10px] border border-dashed border-strong bg-layer-1 text-body-xs-medium text-tertiary"
            >
              {t(`${I18N}.none.thumbnail`)}
            </span>
          }
        />
        {WELCOME_SCREEN_DESIGNS.map((design) => (
          <OptionCard
            key={design.key}
            value={design.key}
            name={t(design.i18n_name)}
            description={t(design.i18n_description)}
            checked={selected === design.key}
            disabled={saving !== null}
            inUseLabel={t(`${I18N}.in_use`)}
            onChoose={(value) => void choose(value)}
            thumbnail={<WelcomeScreenThumbnail design={design.key} />}
            footer={
              <Button
                stretch="auto"
                variant="secondary"
                size="sm"
                label={t(`${I18N}.preview`)}
                aria-label={t(`${I18N}.preview_named`, { name: t(design.i18n_name) })}
                onClick={() => setPreviewing(design.key)}
              />
            }
          />
        ))}
      </div>
      <p className="text-caption-md-regular text-tertiary">{t(`${I18N}.footnote`)}</p>
      {previewing && (
        <WelcomeScreen
          design={previewing}
          name={currentUser?.first_name || currentUser?.display_name}
          logoSrc={VarianceMarkImage}
          onClose={() => setPreviewing(null)}
        />
      )}
    </>
  );
});
