// oxlint-disable promise/always-return
// oxlint-disable no-shadow
// oxlint-disable jsx_a11y/prefer-tag-over-role
/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useState, useRef, useEffect } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { FormProvider, useForm } from "react-hook-form";
// editor
import { ETabIndices, DEFAULT_WORK_ITEM_FORM_VALUES } from "@plane/constants";
import type { EditorRefApi } from "@plane/editor";
// i18n
import { useTranslation } from "@plane/i18n";
import { Button } from "@makeplane/propel/components/button";
import {
  DialogActions,
  DialogBody,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@/components/ui/dialog";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { CloseOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import type { TIssue, TWorkspaceDraftIssue } from "@plane/types";
// hooks
import { Switch } from "@makeplane/propel/components/switch";
import {
  convertWorkItemDataToSearchResponse,
  getUpdateFormDataForReset,
  getChangedIssuefields,
  getTabIndex,
} from "@plane/utils";
// components
import {
  IssueDefaultProperties,
  IssueDescriptionEditor,
  IssueParentTag,
  IssueProjectSelect,
  IssueTitleInput,
} from "@/components/issues/issue-modal/components";
// helpers
// hooks
import { TaskDetailsFormSection } from "@/components/task-details/form-section";
import { useIssueModal } from "@/hooks/context/use-issue-modal";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useLabel } from "@/hooks/store/use-label";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUser } from "@/hooks/store/user";
import { useWorkspaceDraftIssues } from "@/hooks/store/workspace-draft";
import { usePlatformOS } from "@/hooks/use-platform-os";
import { useProjectIssueProperties } from "@/hooks/use-project-issue-properties";

export interface IssueFormProps {
  data?: Partial<TIssue>;
  issueTitleRef: React.MutableRefObject<HTMLInputElement | null>;
  isCreateMoreToggleEnabled: boolean;
  onAssetUpload: (assetId: string) => void;
  onCreateMoreToggleChange: (value: boolean) => void;
  onChange?: (formData: Partial<TIssue> | null) => void;
  onClose: () => void;
  onSubmit: (values: Partial<TIssue>, is_draft_issue?: boolean) => Promise<void>;
  projectId: string;
  isDraft: boolean;
  moveToIssue?: boolean;
  modalTitle?: string;
  primaryButtonText?: {
    default: string;
    loading: string;
  };
  isDuplicateModalOpen: boolean;
  handleDuplicateIssueModal: (isOpen: boolean) => void;
  handleDraftAndClose?: () => void;
  isProjectSelectionDisabled?: boolean;
  showActionButtons?: boolean;
  dataResetProperties?: any[];
}

/** a status or label name as matched across projects */
const comparableName = (name: string | undefined) => name?.trim().toLowerCase();

export const IssueFormRoot = observer(function IssueFormRoot(props: IssueFormProps) {
  const { t } = useTranslation();
  const {
    data,
    issueTitleRef,
    onAssetUpload,
    onChange,
    onClose,
    onSubmit,
    projectId: defaultProjectId,
    isCreateMoreToggleEnabled,
    onCreateMoreToggleChange,
    isDraft,
    moveToIssue = false,
    modalTitle = `${data?.id ? t("update") : isDraft ? t("create_a_draft") : t("create_new_issue")}`,
    primaryButtonText = {
      default: `${data?.id ? t("update") : isDraft ? t("save_to_drafts") : t("save")}`,
      loading: `${data?.id ? t("updating") : t("saving")}`,
    },
    isProjectSelectionDisabled = false,
    showActionButtons = true,
    dataResetProperties = [],
  } = props;

  // states
  const [gptAssistantModal, setGptAssistantModal] = useState(false);
  const [isMoving, setIsMoving] = useState<boolean>(false);

  // refs
  const editorRef = useRef<EditorRefApi>(null);
  const submitBtnRef = useRef<HTMLButtonElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);

  // router
  const { workspaceSlug, projectId: routeProjectId } = useParams();

  // store hooks
  const { getProjectById } = useProject();
  const {
    workItemTemplateId,
    isApplyingTemplate,
    selectedParentIssue,
    setWorkItemTemplateId,
    setSelectedParentIssue,
    getIssueTypeIdOnProjectChange,
    handlePropertyValuesValidation,
    handleCreateUpdatePropertyValues,
    handleTemplateChange,
  } = useIssueModal();
  const { isMobile } = usePlatformOS();
  const { moveIssue } = useWorkspaceDraftIssues();

  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { fetchCycles } = useProjectIssueProperties();
  const { getStateById, fetchProjectStates } = useProjectState();
  const { getLabelById, fetchProjectLabels } = useLabel();
  const { data: currentUser } = useUser();

  // a new work item starts assigned to the person creating it; they can pick someone else or clear it, and an
  // assignee passed in (e.g. creating from an assignee's column) wins
  const formDefaults: Partial<TIssue> = data?.id
    ? DEFAULT_WORK_ITEM_FORM_VALUES
    : { ...DEFAULT_WORK_ITEM_FORM_VALUES, assignee_ids: currentUser?.id ? [currentUser.id] : [] };

  // form info
  const methods = useForm<TIssue>({
    defaultValues: { ...formDefaults, project_id: defaultProjectId, ...data },
    reValidateMode: "onChange",
  });
  const {
    formState,
    formState: { isDirty, isSubmitting, dirtyFields },
    handleSubmit,
    reset,
    watch,
    control,
    getValues,
    setValue,
  } = methods;

  const projectId = watch("project_id");
  // a project task: laid out as Workplace's form, title first and description near the end (TaskDetailsFormSection)
  const isTaskForm = !isDraft && !!workspaceSlug && !!projectId && !!getProjectById(projectId)?.is_task_details_enabled;

  const isDisabled = isSubmitting || isApplyingTemplate;
  // a saved work item can move to another project, and a copy can be made in another one (user's requests,
  // 2 Dec 2026); drafts keep theirs
  const isProjectLocked = (!!data?.id && isDraft) || isProjectSelectionDisabled;

  // a project task has no "Create more": it saves and closes, so a toggle left on elsewhere doesn't carry over
  useEffect(() => {
    if (isTaskForm && isCreateMoreToggleEnabled) onCreateMoreToggleChange(false);
  }, [isTaskForm, isCreateMoreToggleEnabled, onCreateMoreToggleChange]);

  /** Discard, and the Close button of a project task: closes once the description editor has caught up. */
  const handleDiscard = () => {
    if (editorRef.current?.isEditorReadyToDiscard()) {
      onClose();
    } else {
      setToast({
        type: "error",
        title: "Error!",
        message: "Editor is still processing changes. Please wait before proceeding.",
      });
    }
  };

  const { getIndex } = getTabIndex(ETabIndices.ISSUE_FORM, isMobile);

  /**
   * A saved work item, or a copy being made, given another project ("Related to"): its status and labels become the
   * new project's of the same name (status: else the same kind), the parent goes unless it's in that project, and
   * the old project's cycle, module and estimate are dropped. Saving moves the work item (IssueModalBase), or creates
   * the copy there.
   */
  const matchFieldsToProject = async (targetProjectId: string) => {
    const slug = workspaceSlug?.toString();
    if (!slug || !targetProjectId) return;
    const [states, labels] = await Promise.all([
      fetchProjectStates(slug, targetProjectId).catch(() => []),
      fetchProjectLabels(slug, targetProjectId).catch(() => []),
    ]);
    if (getValues("project_id") !== targetProjectId) return; // changed again meanwhile
    const dirty = { shouldDirty: true };
    const current = getStateById(getValues("state_id") ?? "");
    const sameKind = states.filter((state) => state.group === current?.group);
    const state =
      states.find((candidate) => current && comparableName(candidate.name) === comparableName(current.name)) ??
      sameKind.find((candidate) => candidate.default) ??
      sameKind[0] ??
      states.find((candidate) => candidate.default) ??
      states[0];
    setValue("state_id", state?.id ?? null, dirty);
    const labelNames = new Set((getValues("label_ids") ?? []).map((id) => comparableName(getLabelById(id)?.name)));
    setValue(
      "label_ids",
      labels.filter((label) => labelNames.has(comparableName(label.name))).map((label) => label.id),
      dirty
    );
    const parentId = getValues("parent_id");
    if (parentId && getIssueById(parentId)?.project_id !== targetProjectId) setValue("parent_id", null, dirty);
    // the server drops these with the move; not sent
    setValue("cycle_id", null);
    setValue("module_ids", []);
    setValue("estimate_point", null);
  };

  //reset few fields on projectId change
  useEffect(() => {
    if (isDirty) {
      // a saved task being moved, or a copy being made: keep what's filled in, matched to the new project
      if ((data?.id || data?.sourceIssueId) && !isDraft && projectId) {
        void matchFieldsToProject(projectId);
      } else if (workItemTemplateId) {
        // reset work item template id
        setWorkItemTemplateId(null);
        reset({ ...formDefaults, project_id: projectId });
        editorRef.current?.clearEditor();
      } else {
        // assignees are cleared for the other project, except the default (the person creating it)
        reset({ ...getUpdateFormDataForReset(projectId, getValues()), assignee_ids: formDefaults.assignee_ids });
      }
    }
    if (projectId && routeProjectId !== projectId) fetchCycles(workspaceSlug?.toString(), projectId);

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Reset form when data prop changes
  useEffect(() => {
    if (data) {
      reset({ ...formDefaults, project_id: projectId, ...data });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dataResetProperties]);

  // Update the issue type id when the project id changes
  useEffect(() => {
    const issueTypeId = watch("type_id");

    // if issue type id is present or project not available, return
    if (issueTypeId || !projectId) return;

    // get issue type id on project change
    const issueTypeIdOnProjectChange = getIssueTypeIdOnProjectChange(projectId);
    if (issueTypeIdOnProjectChange) setValue("type_id", issueTypeIdOnProjectChange, { shouldValidate: true });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, projectId]);

  useEffect(() => {
    if (workItemTemplateId && editorRef.current) {
      handleTemplateChange({
        workspaceSlug: workspaceSlug?.toString(),
        reset,
        editorRef,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workItemTemplateId]);

  const handleFormSubmit = async (formData: Partial<TIssue>, is_draft_issue = false) => {
    // Check if the editor is ready to discard
    if (!editorRef.current?.isEditorReadyToDiscard()) {
      setToast({
        type: "error",
        title: t("error"),
        message: t("editor_is_not_ready_to_discard_changes"),
      });
      return;
    }

    // check for required properties validation
    if (
      !handlePropertyValuesValidation({
        projectId: projectId,
        workspaceSlug: workspaceSlug?.toString(),
        watch: watch,
        isDraft: isDraft || is_draft_issue,
      })
    )
      return;

    const submitData = !data?.id
      ? formData
      : {
          ...getChangedIssuefields(formData, dirtyFields as { [key: string]: boolean | undefined }),
          project_id: getValues<"project_id">("project_id"),
          id: data.id,
          description_html: formData.description_html ?? "<p></p>",
          type_id: getValues<"type_id">("type_id"),
        };

    // this condition helps to move the issues from draft to project issues
    if (formData.hasOwnProperty("is_draft")) submitData.is_draft = formData.is_draft;

    await onSubmit(submitData, is_draft_issue)
      .then(() => {
        setGptAssistantModal(false);
        if (isCreateMoreToggleEnabled && workItemTemplateId) {
          handleTemplateChange({
            workspaceSlug: workspaceSlug?.toString(),
            reset,
            editorRef,
          });
        } else {
          reset({
            ...formDefaults,
            ...(isCreateMoreToggleEnabled ? { ...data } : {}),
            project_id: getValues<"project_id">("project_id"),
            type_id: getValues<"type_id">("type_id"),
            description_html: data?.description_html ?? "<p></p>",
          });
          editorRef?.current?.clearEditor();
        }
      })
      .catch((error) => {
        console.error(error);
      });
  };

  const handleMoveToProjects = async () => {
    if (!data?.id || !data?.project_id || !data) return;
    setIsMoving(true);
    try {
      await handleCreateUpdatePropertyValues({
        issueId: data.id,
        issueTypeId: data.type_id,
        projectId: data.project_id,
        workspaceSlug: workspaceSlug?.toString(),
        isDraft: true,
      });

      await moveIssue(workspaceSlug.toString(), data.id, {
        ...data,
        ...getValues(),
      } as TWorkspaceDraftIssue);
    } catch {
      setToast({
        type: "error",
        title: "Error!",
        message: "Failed to move project task to project. Please try again.",
      });
    } finally {
      setIsMoving(false);
    }
  };

  const condition =
    (watch("name") && watch("name") !== "") || (watch("description_html") && watch("description_html") !== "<p></p>");

  const handleFormChange = () => {
    if (!onChange) return;

    if (isDirty && condition) onChange(watch());
    else onChange(null);
  };

  // executing this useEffect when the parent_id coming from the component prop
  useEffect(() => {
    const parentId = watch("parent_id") || undefined;
    if (!parentId) return;
    if (parentId === selectedParentIssue?.id || selectedParentIssue) return;

    const issue = getIssueById(parentId);
    if (!issue) return;

    const projectDetails = getProjectById(issue.project_id);
    if (!projectDetails) return;

    const stateDetails = getStateById(issue.state_id);

    setSelectedParentIssue(
      convertWorkItemDataToSearchResponse(workspaceSlug?.toString(), issue, projectDetails, stateDetails)
    );
    // oxlint-disable-next-line eslint-plugin-react-hooks/exhaustive-deps
  }, [watch, getIssueById, getProjectById, selectedParentIssue, getStateById]);

  // executing this useEffect when isDirty changes
  useEffect(() => {
    if (!onChange) return;

    if (isDirty && condition) onChange(watch());
    else onChange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDirty]);

  useEffect(() => {
    const formElement = formRef?.current;
    const modalElement = modalContainerRef?.current;

    if (!formElement || !modalElement) return;

    const resizeObserver = new ResizeObserver(() => {
      modalElement.style.maxHeight = `${formElement?.offsetHeight}px`;
    });

    resizeObserver.observe(formElement);

    return () => {
      resizeObserver.disconnect();
    };
  }, [formRef, modalContainerRef]);

  const titleInput = (
    <IssueTitleInput
      control={control}
      issueTitleRef={issueTitleRef}
      formState={formState}
      handleFormChange={handleFormChange}
      size={isTaskForm ? "md" : "2xl"}
      placeholder={isTaskForm ? "Project task name" : undefined}
      requiredMessage={isTaskForm ? "Project task name is required" : undefined}
    />
  );
  const descriptionEditor = (
    <IssueDescriptionEditor
      control={control}
      isDraft={isDraft}
      issueName={watch("name")}
      issueId={data?.id}
      descriptionHtmlData={data?.description_html}
      editorRef={editorRef}
      submitBtnRef={submitBtnRef}
      gptAssistantModal={gptAssistantModal}
      workspaceSlug={workspaceSlug?.toString()}
      projectId={projectId}
      handleFormChange={handleFormChange}
      handleDescriptionHTMLDataChange={(description_html) =>
        setValue<"description_html">("description_html", description_html)
      }
      setGptAssistantModal={setGptAssistantModal}
      handleGptAssistantClose={() => reset(getValues())}
      onAssetUpload={onAssetUpload}
      onClose={onClose}
    />
  );

  return (
    <FormProvider {...methods}>
      {/* The form relays DialogContent's max-height into Main/Body: the description scrolls in
          DialogBody, default properties stay pinned in Main and buttons live in DialogActions. */}
      <div className="flex min-h-0 flex-1 gap-2 bg-transparent">
        <form
          ref={formRef}
          onSubmit={handleSubmit(
            (data) => handleFormSubmit(data),
            // a missing name (checked first): bring it into view, as the other required fields are
            () =>
              window.requestAnimationFrame(() =>
                document
                  .querySelector("[data-task-detail-error]")
                  ?.scrollIntoView({ behavior: "smooth", block: "center" })
              )
          )}
          className="flex min-h-0 w-full flex-1 flex-col"
        >
          <DialogMain>
            <DialogHeader>
              <DialogHeading>
                <DialogTitle>{modalTitle}</DialogTitle>
              </DialogHeading>
              {isTaskForm && (
                // where propel's DialogCloseGroup puts it; its own `inset-e-4` isn't in this app's Tailwind build
                <div className="absolute end-4 top-4 z-10">
                  <IconButton
                    size="sm"
                    variant="tertiary"
                    icon={<Icon icon={CloseOutline} />}
                    aria-label="Close"
                    onClick={handleDiscard}
                  />
                </div>
              )}
              {/* a project task picks its project in the form ("Related to", step 1): no second picker up here */}
              {!isTaskForm && (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-x-1">
                    <IssueProjectSelect
                      control={control}
                      disabled={isProjectLocked}
                      handleFormChange={handleFormChange}
                    />
                  </div>
                </div>
              )}
              {watch("parent_id") && selectedParentIssue && (
                <IssueParentTag
                  control={control}
                  selectedParentIssue={selectedParentIssue}
                  handleFormChange={handleFormChange}
                  setSelectedParentIssue={setSelectedParentIssue}
                />
              )}
              {!isTaskForm && titleInput}
            </DialogHeader>
            <DialogBody tabIndex={0} render={<div className="vertical-scrollbar scrollbar-sm" />}>
              {isTaskForm && workspaceSlug ? (
                <TaskDetailsFormSection
                  workspaceSlug={workspaceSlug.toString()}
                  projectId={projectId}
                  issueId={data?.id}
                  titleField={titleInput}
                  descriptionField={descriptionEditor}
                  isProjectSelectionDisabled={isProjectLocked}
                  handleFormChange={handleFormChange}
                />
              ) : (
                descriptionEditor
              )}
            </DialogBody>
            <div className="shrink-0">
              <IssueDefaultProperties
                control={control}
                id={data?.id}
                projectId={projectId}
                workspaceSlug={workspaceSlug?.toString()}
                selectedParentIssue={selectedParentIssue}
                startDate={watch("start_date")}
                targetDate={watch("target_date")}
                parentId={watch("parent_id")}
                isDraft={isDraft}
                handleFormChange={handleFormChange}
                setSelectedParentIssue={setSelectedParentIssue}
                onlyMissingFromForm={isTaskForm}
              />
            </div>
          </DialogMain>
          {showActionButtons && (
            <DialogActions>
              {!data?.id && !isTaskForm && (
                <label className="inline-flex cursor-pointer items-center gap-1.5" tabIndex={getIndex("create_more")}>
                  <Switch
                    size="sm"
                    checked={isCreateMoreToggleEnabled}
                    onCheckedChange={(checked) => onCreateMoreToggleChange(checked)}
                    aria-label={t("create_more")}
                  />
                  <span className="text-caption-sm-regular">{t("create_more")}</span>
                </label>
              )}
              <div tabIndex={getIndex("discard_button")}>
                <Button variant="secondary" size="md" stretch="auto" onClick={handleDiscard} label={t("discard")} />
              </div>
              <div tabIndex={isDraft ? getIndex("submit_button") : getIndex("draft_button")}>
                <Button
                  variant={moveToIssue ? "secondary" : "primary"}
                  size="md"
                  stretch="auto"
                  type="submit"
                  ref={submitBtnRef}
                  loading={isSubmitting}
                  disabled={isDisabled}
                  label={isSubmitting ? primaryButtonText.loading : primaryButtonText.default}
                />
              </div>
              {moveToIssue && (
                <Button
                  variant="primary"
                  type="button"
                  loading={isMoving}
                  onClick={handleMoveToProjects}
                  disabled={isMoving}
                  size="md"
                  stretch="auto"
                  label={t("add_to_project")}
                />
              )}
            </DialogActions>
          )}
        </form>
      </div>
    </FormProvider>
  );
});
