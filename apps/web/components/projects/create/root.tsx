/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import type { FieldErrors } from "react-hook-form";
import { FormProvider, useForm } from "react-hook-form";
// plane imports
import { useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { CloseOutline } from "@makeplane/propel/icons";
import { ETabIndices } from "@plane/constants";
import { EFileAssetType } from "@plane/types";
import { getTabIndex } from "@plane/utils";
// components
import { ProjectDescriptionField, ProjectNameField } from "@/components/project/create/common-attributes";
import ProjectCreateHeader from "@/components/project/create/header";
import ProjectCreateButtons from "@/components/project/create/project-create-buttons";
import { useProjectDetailFieldNodes } from "@/components/project-details/fields";
import {
  EMPTY_PROJECT_DETAIL_FORM,
  showProjectDetailErrors,
  toProjectDetailPayload,
  validateProjectDetailForm,
} from "@/components/project-details/helpers";
import type {
  TProjectDetailFormErrors,
  TProjectDetailFormKey,
  TProjectDetailFormValues,
} from "@/components/project-details/types";
// hooks
import { getCoverImageType, uploadCoverImage } from "@/helpers/cover-image.helper";
import { useProject } from "@/hooks/store/use-project";
import { usePlatformOS } from "@/hooks/use-platform-os";
// plane web types
import type { TProject } from "@plane/types";
import { ProjectAttributes } from "./attributes";
import { FormSection, FormStepRail, Span, projectFormStepId } from "./form-layout";
import { getProjectFormValues } from "./utils";

// Grouped like the project task form: the project, its owner and schedule, its type and status, its customer and links;
// the optional extras folded away until needed. Steps down the left, fields on a 6-column grid (user's request,
// 4 Dec 2026). Every field of the Workplace "Creating New Project" form is still here.
const STEPS = [
  { title: "Project basics", hint: "Its name, kind, status and who can see it" },
  { title: "Ownership & schedule", hint: "Who runs it, when, and the effort" },
  { title: "Customer & links", hint: "Who it's for, where its documents are" },
  { title: "More details", hint: "Optional: description and Salesforce org" },
] as const;
/** the fields in the folded "More details" step: an error on one opens it */
const MORE_DETAIL_KEYS: TProjectDetailFormKey[] = ["salesforce_org_id"];

export type TCreateProjectFormProps = {
  setToFavorite?: boolean;
  workspaceSlug: string;
  onClose: () => void;
  handleNextStep: (projectId: string) => void;
  data?: Partial<TProject>;
  templateId?: string;
  updateCoverImageStatus: (projectId: string, coverImage: string) => Promise<void>;
};

export const CreateProjectForm = observer(function CreateProjectForm(props: TCreateProjectFormProps) {
  const { setToFavorite, workspaceSlug, data, onClose, handleNextStep, updateCoverImageStatus } = props;
  // store
  const { t } = useTranslation();
  const { addProjectToFavorites, createProject, updateProject } = useProject();
  // states
  // the Workplace project fields; "Assigned To" is the form's project_lead
  const [details, setDetails] = useState<TProjectDetailFormValues>(EMPTY_PROJECT_DETAIL_FORM);
  const [detailErrors, setDetailErrors] = useState<TProjectDetailFormErrors>({});
  // More details (optional fields only) starts folded
  const [moreOpen, setMoreOpen] = useState(false);
  const [activeStep, setActiveStep] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  // form info
  const methods = useForm<TProject>({
    defaultValues: { ...getProjectFormValues(), ...data },
    reValidateMode: "onChange",
  });
  const { handleSubmit, reset, setValue, watch } = methods;
  const projectLead = watch("project_lead");
  const { isMobile } = usePlatformOS();
  const { getIndex } = getTabIndex(ETabIndices.PROJECT_CREATE, isMobile);

  // the step being read: the last one whose top has passed the top of the scrolling form
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const onScroll = () => {
      const top = scroller.getBoundingClientRect().top + 24;
      let current = 1;
      for (let step = 1; step <= STEPS.length; step++) {
        const section = document.getElementById(projectFormStepId(step));
        if (section && section.getBoundingClientRect().top <= top) current = step;
      }
      // at the very bottom, the last step is the one in view
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) current = STEPS.length;
      setActiveStep(current);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, []);
  const pickStep = (step: number) => {
    if (step === STEPS.length) setMoreOpen(true);
    setActiveStep(step);
    window.requestAnimationFrame(() =>
      document.getElementById(projectFormStepId(step))?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  };

  /** Shows the project fields' messages, opening More details when one of them is there. */
  const flagDetailErrors = (errors: TProjectDetailFormErrors) => {
    setDetailErrors(errors);
    if (MORE_DETAIL_KEYS.some((key) => key in errors)) setMoreOpen(true);
  };
  const handleAddToFavorites = (projectId: string) => {
    if (!workspaceSlug) return;

    addProjectToFavorites(workspaceSlug.toString(), projectId).catch(() => {
      setToast({
        type: "error",
        title: t("toast.error"),
        message: t("failed_to_remove_project_from_favorites"),
      });
    });
  };

  const checkDetails = (lead: unknown) => {
    const errors = validateProjectDetailForm(details, typeof lead === "string" ? lead : null);
    flagDetailErrors(errors);
    return errors;
  };

  // the name / identifier fields show their own errors; still flag the project fields in the same pass
  const onInvalid = (_errors: FieldErrors<TProject>) => {
    showProjectDetailErrors(checkDetails(methods.getValues("project_lead")));
    // a missing name or Project ID (at the top) comes first: bring the first message into view, as for the others
    window.requestAnimationFrame(() =>
      scrollRef.current
        ?.querySelector("[data-project-detail-error]")
        ?.scrollIntoView({ behavior: "smooth", block: "center" })
    );
  };

  const onSubmit = async (formData: Partial<TProject>) => {
    const errors = checkDetails(formData.project_lead);
    if (Object.keys(errors).length) {
      showProjectDetailErrors(errors);
      return;
    }
    // Upper case identifier
    formData.identifier = formData.identifier?.toUpperCase();
    const coverImage = formData.cover_image_url;
    let uploadedAssetUrl: string | null = null;

    if (coverImage) {
      const imageType = getCoverImageType(coverImage);

      if (imageType === "local_static") {
        try {
          uploadedAssetUrl = await uploadCoverImage(coverImage, {
            workspaceSlug: workspaceSlug.toString(),
            entityIdentifier: "",
            entityType: EFileAssetType.PROJECT_COVER,
            isUserAsset: false,
          });
        } catch (error) {
          console.error("Error uploading cover image:", error);
          setToast({
            type: "error",
            title: t("toast.error"),
            message: error instanceof Error ? error.message : "Failed to upload cover image",
          });
          return Promise.reject(error);
        }
      } else {
        formData.cover_image = coverImage;
        formData.cover_image_asset = null;
      }
    }

    // project_details isn't a project field: the server saves it alongside the new project
    const payload = { ...formData, project_details: toProjectDetailPayload(details) } as Partial<TProject>;
    return createProject(workspaceSlug.toString(), payload)
      .then(async (res) => {
        if (uploadedAssetUrl) {
          await updateCoverImageStatus(res.id, uploadedAssetUrl);
          await updateProject(workspaceSlug.toString(), res.id, { cover_image_url: uploadedAssetUrl });
        } else if (coverImage && coverImage.startsWith("http")) {
          await updateCoverImageStatus(res.id, coverImage);
          await updateProject(workspaceSlug.toString(), res.id, { cover_image_url: coverImage });
        }
        setToast({
          type: "success",
          title: t("success"),
          message: t("project_created_successfully"),
        });

        if (setToFavorite) {
          handleAddToFavorites(res.id);
        }
        return handleNextStep(res.id);
      })
      .catch((err) => {
        try {
          // Handle the new error format where codes are nested in arrays under field names
          const errorData = err?.data ?? {};

          // the server's own check of the project fields (field -> message)
          if (errorData.project_details && typeof errorData.project_details === "object") {
            const serverErrors = Object.fromEntries(
              Object.entries(errorData.project_details as Record<string, string | string[]>).map(([key, value]) => [
                key,
                Array.isArray(value) ? value.join(" ") : String(value),
              ])
            ) as TProjectDetailFormErrors;
            flagDetailErrors(serverErrors);
            showProjectDetailErrors(serverErrors);
            return;
          }

          const nameError = errorData.name?.includes("PROJECT_NAME_ALREADY_EXIST");
          const identifierError = errorData?.identifier?.includes("PROJECT_IDENTIFIER_ALREADY_EXIST");
          const nameSpecialCharError = errorData?.name?.includes("PROJECT_NAME_CANNOT_CONTAIN_SPECIAL_CHARACTERS");

          if (nameError || identifierError || nameSpecialCharError) {
            if (nameError) {
              // under the name too: the name may be a project's they can't see, which the form couldn't know
              methods.setError("name", { type: "server", message: t("project_name_already_taken") });
              setToast({
                type: "error",
                title: t("toast.error"),
                message: t("project_name_already_taken"),
              });
            }

            if (identifierError) {
              setToast({
                type: "error",
                title: t("toast.error"),
                message: t("project_identifier_already_taken"),
              });
            }

            if (nameSpecialCharError) {
              setToast({
                type: "error",
                title: t("toast.error"),
                message: t("project_name_cannot_contain_special_characters"),
              });
            }
          } else {
            setToast({
              type: "error",
              title: t("toast.error"),
              message: t("something_went_wrong"),
            });
          }
        } catch (error) {
          // Fallback error handling if the error processing fails
          console.error("Error processing API error:", error);
          setToast({
            type: "error",
            title: t("toast.error"),
            message: t("something_went_wrong"),
          });
        }
      });
  };

  const clearDetailError = (key: TProjectDetailFormKey) =>
    setDetailErrors((previous) => {
      if (!(key in previous)) return previous;
      const { [key]: _cleared, ...rest } = previous;
      return rest;
    });

  const handleClose = () => {
    onClose();
    setTimeout(() => {
      reset();
      setDetails(EMPTY_PROJECT_DETAIL_FORM);
      setDetailErrors({});
      setMoreOpen(false);
      setActiveStep(1);
    }, 300);
  };

  const detailFields = useProjectDetailFieldNodes({
    workspaceSlug: workspaceSlug.toString(),
    values: details,
    onChange: (patch) => setDetails((previous) => ({ ...previous, ...patch })),
    errors: detailErrors,
    onClearError: clearDetailError,
    lead: typeof projectLead === "string" ? projectLead : null,
    onLeadChange: (lead) => setValue("project_lead", lead),
  });

  return (
    <FormProvider {...methods}>
      {/* a title bar and the buttons stay put; the steps scroll between them */}
      <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-subtle px-5 py-4">
          <div className="flex min-w-0 flex-col">
            <h3 className="text-body-md-semibold text-primary">{t("create_project")}</h3>
            <p className="text-caption-md-regular text-tertiary">
              Set up a Variance project: its details, owner, schedule and customer.
            </p>
          </div>
          <IconButton
            size="sm"
            variant="tertiary"
            icon={<Icon icon={CloseOutline} />}
            aria-label={t("close")}
            onClick={handleClose}
            tabIndex={getIndex("close")}
          />
        </div>
        <div
          ref={scrollRef}
          className="vertical-scrollbar scrollbar-sm min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5"
        >
          <div className="variance-project-form flex w-full gap-6">
            <FormStepRail steps={STEPS} active={activeStep} onPick={pickStep} />
            <div className="flex min-w-0 flex-1 flex-col gap-4">
              <FormSection step={1} steps={STEPS}>
                {/* the cover, shorter than before; the logo hangs over its lower edge, hence the room below */}
                <div className="vt-span-6 pb-6">
                  <ProjectCreateHeader
                    handleClose={handleClose}
                    isMobile={isMobile}
                    isClosable={false}
                    className="h-28"
                  />
                </div>
                <ProjectNameField isMobile={isMobile} />
                <ProjectAttributes isMobile={isMobile} />
                <Span span={3}>{detailFields.project_type}</Span>
                <Span span={3}>{detailFields.status}</Span>
              </FormSection>
              <FormSection step={2} steps={STEPS}>
                <Span span={2}>{detailFields.project_lead}</Span>
                <Span span={2}>{detailFields.start_date}</Span>
                <Span span={2}>{detailFields.target_end_date}</Span>
                <Span span={2}>{detailFields.actual_end_date}</Span>
                <Span span={2}>{detailFields.estimated_hours}</Span>
                <Span span={2}>{detailFields.progress}</Span>
              </FormSection>
              <FormSection step={3} steps={STEPS}>
                <Span span={3}>{detailFields.customer_name}</Span>
                <Span span={3}>{detailFields.related_to}</Span>
                <Span span={3}>{detailFields.user_manual_url}</Span>
                <Span span={3}>{detailFields.project_url}</Span>
              </FormSection>
              <FormSection
                step={4}
                steps={STEPS}
                collapsible
                open={moreOpen}
                onToggle={() => setMoreOpen((value) => !value)}
              >
                <ProjectDescriptionField isMobile={isMobile} />
                <Span span={6}>{detailFields.salesforce_org_id}</Span>
              </FormSection>
            </div>
          </div>
        </div>
        <div className="shrink-0 px-5">
          <ProjectCreateButtons handleClose={handleClose} />
        </div>
      </form>
    </FormProvider>
  );
});
