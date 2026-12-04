/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ChangeEvent } from "react";
import { Controller, useFormContext } from "react-hook-form";
import { Field } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { TextArea, TextAreaGroup } from "@makeplane/propel/components/text-area";
// plane imports
import { ETabIndices } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { TProject } from "@plane/types";
import { getTabIndex } from "@plane/utils";
// local imports
import { useProjectNameTaken } from "../use-project-name-taken";

type Props = {
  isMobile: boolean;
  handleFormOnChange?: () => void;
};

/**
 * The Create Project popup's name field (two thirds of a row of its 6-column grid, .variance-task-grid in globals.css).
 * There's no Project ID field: the server gives a new project the workspace's next PRO number (user's request,
 * 4 Dec 2026; it can be changed later in the project's settings). A message carries `data-project-detail-error`, so a
 * failed Create scrolls to it as to the project fields' messages.
 */
export function ProjectNameField(props: Props) {
  const { isMobile, handleFormOnChange } = props;
  const {
    formState: { errors },
    control,
    trigger,
  } = useFormContext<TProject>();
  // project names are unique whatever their case: said as it's typed, and saving is stopped
  const isNameTaken = useProjectNameTaken();
  const { getIndex } = getTabIndex(ETabIndices.PROJECT_CREATE, isMobile);
  const { t } = useTranslation();

  const handleNameChange =
    (onChange: (event: ChangeEvent<HTMLInputElement>) => void) => (e: ChangeEvent<HTMLInputElement>) => {
      onChange(e);
      // a name in use shows "already exists" straight away (and clears once changed), not only on Create
      if (isNameTaken(e.target.value) || errors.name) void trigger("name");
      handleFormOnChange?.();
    };

  return (
    <div className="vt-span-4 flex min-w-0 flex-col gap-1.5">
      <label htmlFor="name" className="text-body-xs-medium text-secondary">
        {t("project_name")}
        <span className="text-danger-primary"> *</span>
      </label>
      <Controller
        control={control}
        name="name"
        rules={{
          required: t("name_is_required"),
          maxLength: {
            value: 255,
            message: t("title_should_be_less_than_255_characters"),
          },
          validate: (value) => !isNameTaken(value) || t("project_name_already_taken"),
        }}
        render={({ field: { value, onChange } }) => (
          <Field name="name" invalid={Boolean(errors.name)}>
            <InputGroup size="md">
              <Input
                size="md"
                id="name"
                name="name"
                type="text"
                value={value}
                onChange={handleNameChange(onChange)}
                placeholder="e.g. SuiteCRM – Customer Portal"
                tabIndex={getIndex("name")}
              />
            </InputGroup>
          </Field>
        )}
      />
      {errors?.name?.message && (
        <span data-project-detail-error className="text-caption-md-regular text-danger-primary">
          {errors.name.message}
        </span>
      )}
    </div>
  );
}

/** The project's description: a whole row, in the popup's optional "More details" step. */
export function ProjectDescriptionField(props: Props) {
  const { isMobile, handleFormOnChange } = props;
  const {
    formState: { errors },
    control,
  } = useFormContext<TProject>();
  const { getIndex } = getTabIndex(ETabIndices.PROJECT_CREATE, isMobile);
  const { t } = useTranslation();

  return (
    <div className="vt-span-6 flex min-w-0 flex-col gap-1.5">
      <label htmlFor="description" className="text-body-xs-medium text-secondary">
        {t("description")}
      </label>
      <Controller
        name="description"
        control={control}
        render={({ field: { value, onChange } }) => (
          <Field name="description" invalid={Boolean(errors?.description)}>
            <TextAreaGroup resize="none">
              <TextArea
                size="md"
                surface="field"
                autoResize
                maxRows={8}
                id="description"
                name="description"
                value={value}
                placeholder="What the project is about"
                onChange={(e) => {
                  onChange(e);
                  handleFormOnChange?.();
                }}
                tabIndex={getIndex("description")}
              />
            </TextAreaGroup>
          </Field>
        )}
      />
    </div>
  );
}
