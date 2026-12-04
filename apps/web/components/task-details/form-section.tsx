/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { Controller, useFormContext } from "react-hook-form";
// plane imports
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { TextArea, TextAreaGroup } from "@makeplane/propel/components/text-area";
import { CalendarOutline, ChevronDownOutline, CloseOutline, ParentOutline } from "@makeplane/propel/icons";
import { PriorityIcon } from "@plane/blocks/icons";
import { DateSelect } from "@plane/blocks/property-select";
import { Select } from "@plane/blocks/select";
import { ISSUE_PRIORITIES } from "@plane/constants";
import type { TIssue } from "@plane/types";
import { cn, getDate, renderFormattedDate, renderFormattedPayloadDate } from "@plane/utils";
// components
import { MemberSelect } from "@/components/dropdowns/member/member-select";
import { ProjectSelect } from "@/components/dropdowns/project/project-select";
import { StateSelect } from "@/components/dropdowns/state/state-select";
import { ParentIssuesListModal } from "@/components/issues/parent-issues-list-modal";
import { useProjectMilestones, useWorkItemMilestone } from "@/components/milestones/helpers";
import { useIssueTimeEstimate } from "@/components/worklogs/helpers";
// hooks
import { useIssueModal } from "@/hooks/context/use-issue-modal";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserProfile } from "@/hooks/store/user";
// local imports
import { PicklistSelect, TaskDetailFieldInput } from "./field-input";
import { readTaskDetailsForm } from "./form-values";
import type { TTaskDetailsFormErrors, TTaskDetailsFormValues } from "./form-values";
import { TASK_DETAIL_FIELDS, useTaskDetail, useTaskDetailOptions } from "./helpers";
import type { TTaskDetail, TTaskDetailField } from "./types";

type TPriorityOption = (typeof ISSUE_PRIORITIES)[number];
// Workplace has no "None" priority: the field is required
const PRIORITY_OPTIONS = ISSUE_PRIORITIES.filter((priority) => priority.key !== "none");

const FIELD_BY_KEY = Object.fromEntries(TASK_DETAIL_FIELDS.map((field) => [field.key, field])) as Record<
  keyof TTaskDetail,
  TTaskDetailField
>;

type Props = {
  workspaceSlug: string;
  projectId: string | null;
  /** set when editing an existing work item */
  issueId?: string;
  /** the work item's title input: "Project task name", the first field of the Workplace form */
  titleField: ReactNode;
  /** the description editor: near the end, under "Description details", as on the Workplace form */
  descriptionField: ReactNode;
  /** "Related to" (the project) can't change: editing, a copy, or a form opened for one project */
  isProjectSelectionDisabled?: boolean;
  /** tells the modal the form changed, so unsaved work is kept */
  handleFormChange?: () => void;
};

/** Message under a field the Save check flagged; also the anchor the form scrolls to. */
function FieldError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <span data-task-detail-error className="text-caption-md-regular text-danger-primary">
      {message}
    </span>
  );
}

function Label({ text, required }: { text: string; required?: boolean }) {
  return (
    <span className="text-body-xs-medium text-secondary">
      {text}
      {required && <span className="text-danger-primary"> *</span>}
    </span>
  );
}

/** One field: its label, control and message. A third of a row (a full row when `wide`) of the 6-column grid. */
function Cell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className={cn("flex min-w-0 flex-col gap-1.5", wide ? "vt-span-6" : "vt-span-2")}>{children}</div>;
}

/** Puts a field over `span` of the grid's 6 columns: 3 for half a row, 4 for two thirds, 6 for the whole row. */
function Span({ span, children }: { span: 3 | 4 | 6; children: ReactNode }) {
  const className = { 3: "vt-span-3", 4: "vt-span-4", 6: "vt-span-6" }[span];
  return <div className={cn("flex min-w-0 flex-col", className)}>{children}</div>;
}

const STEPS = [
  { title: "Task basics", hint: "What it is, which project, who does it" },
  { title: "Schedule & effort", hint: "When it runs and how long it takes" },
  { title: "Links & code review", hint: "Where the code is, review or not" },
  { title: "Description", hint: "Explain the work" },
  { title: "More details", hint: "Optional extras" },
] as const;
const stepId = (step: number) => `task-form-step-${step}`;

/**
 * One step of the form: a number, a title and a one-line hint, then its fields on a 6-column grid. A `collapsible`
 * step (optional fields only) folds away; `open` / `onToggle` say whether it's open.
 */
function Section(props: {
  step: number;
  children: ReactNode;
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const { step, children, collapsible = false, open = true, onToggle } = props;
  const { title, hint } = STEPS[step - 1];
  const isOpen = !collapsible || open;
  const heading = (
    <>
      <span className="grid size-6 flex-shrink-0 place-items-center rounded-full bg-accent-primary text-caption-md-semibold text-on-color">
        {step}
      </span>
      <span className="flex min-w-0 flex-col text-left">
        <span className="text-body-sm-semibold text-primary">{title}</span>
        <span className="text-caption-md-regular text-tertiary">{hint}</span>
      </span>
    </>
  );
  return (
    <section id={stepId(step)} className="scroll-mt-2 rounded-xl border-[0.5px] border-subtle bg-layer-1 p-5">
      {collapsible ? (
        <button type="button" aria-expanded={isOpen} onClick={onToggle} className="flex w-full items-center gap-3">
          {heading}
          <span className="ml-auto flex items-center gap-1 text-caption-md-medium text-tertiary">
            {isOpen ? "Hide" : "Show"}
            <ChevronDownOutline className={cn("size-4 transition-transform", !isOpen && "-rotate-90")} />
          </span>
        </button>
      ) : (
        <div className="flex items-center gap-3">{heading}</div>
      )}
      {/* the grid is defined in globals.css (.variance-task-grid): equal columns in every browser */}
      {isOpen && <div className="variance-task-grid mt-4">{children}</div>}
    </section>
  );
}

/** The steps down the left: where you are, and a click jumps to a step (opening More details when it's folded). */
function StepRail(props: { active: number; onPick: (step: number) => void }) {
  const { active, onPick } = props;
  return (
    <nav aria-label="Form steps" className="sticky top-0 hidden w-52 flex-shrink-0 self-start lg:block">
      <ol className="flex flex-col gap-1">
        {STEPS.map(({ title, hint }, index) => {
          const step = index + 1;
          const current = step === active;
          return (
            <li key={title}>
              <button
                type="button"
                onClick={() => onPick(step)}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
                  current ? "bg-accent-subtle" : "hover:bg-layer-transparent-hover"
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid size-5 flex-shrink-0 place-items-center rounded-full text-caption-sm-semibold",
                    current ? "bg-accent-primary text-on-color" : "bg-layer-3 text-secondary"
                  )}
                >
                  {step}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className={cn("text-body-xs-semibold", current ? "text-primary" : "text-secondary")}>
                    {title}
                  </span>
                  <span className="text-caption-sm-regular text-tertiary">{hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 px-2.5 text-caption-sm-regular text-tertiary">
        Fields marked <span className="text-danger-primary">*</span> are required.
      </p>
    </nav>
  );
}

/**
 * The create / edit work item form of a project with task details on, laid out as Workplace's "Creating New Project
 * Task" form, row by row: Project task details, Custom information, Code review, Description details. Status, Related
 * to (the project) and the parent task are the same values as the pills of the form.
 */
export const TaskDetailsFormSection = observer(function TaskDetailsFormSection(props: Props) {
  const {
    workspaceSlug,
    projectId,
    issueId,
    titleField,
    descriptionField,
    isProjectSelectionDisabled = false,
    handleFormChange,
  } = props;
  const { getProjectById } = useProject();
  const project = projectId ? getProjectById(projectId) : undefined;
  const enabled = !!project?.is_task_details_enabled;
  const withExpectedTime = !!project?.is_time_tracking_enabled;
  const withMilestone = !!project?.is_milestone_enabled;
  const {
    issuePropertyValues,
    setIssuePropertyValues,
    issuePropertyValueErrors,
    setIssuePropertyValueErrors,
    allowedProjectIds,
    selectedParentIssue,
    setSelectedParentIssue,
  } = useIssueModal();
  const { getProjectDefaultStateId } = useProjectState();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const [parentModalOpen, setParentModalOpen] = useState(false);
  // More details starts folded for a new task, open when editing (its values show)
  const [moreOpen, setMoreOpen] = useState(!!issueId);
  const [activeStep, setActiveStep] = useState(1);
  const layoutRef = useRef<HTMLDivElement>(null);
  // the step being read: the last one whose top has passed the top of the scrolling form
  useEffect(() => {
    const scroller = layoutRef.current?.closest(".vertical-scrollbar");
    if (!scroller) return;
    const onScroll = () => {
      const top = scroller.getBoundingClientRect().top + 24;
      let current = 1;
      for (let step = 1; step <= STEPS.length; step++) {
        const section = document.getElementById(stepId(step));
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
      document.getElementById(stepId(step))?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  };
  const values = readTaskDetailsForm(issuePropertyValues);
  const errors = issuePropertyValueErrors as TTaskDetailsFormErrors;
  const options = useTaskDetailOptions(workspaceSlug, enabled);
  // start / end date are the work item's own dates (the same values as the pills under the form)
  const { control, watch, setValue, getValues } = useFormContext<TIssue>();
  const { data: userProfile } = useUserProfile();
  const startDate = getDate(watch("start_date")) ?? null;
  const targetDate = getDate(watch("target_date")) ?? null;
  const parentId = watch("parent_id");
  const parent = parentId && selectedParentIssue?.id === parentId ? selectedParentIssue : null;
  // set by the app when the task moves to a completed status, as Workplace fills it in
  const completedAt = issueId ? getIssueById(issueId)?.completed_at : null;

  // editing: start from what the work item already has
  const loadExisting = enabled && !!issueId && values.loaded_for !== issueId;
  const { taskDetail } = useTaskDetail(workspaceSlug, projectId ?? "", issueId ?? "", loadExisting);
  const { estimate } = useIssueTimeEstimate(
    workspaceSlug,
    projectId ?? "",
    issueId ?? "",
    loadExisting && withExpectedTime
  );
  const { milestone: existingMilestone, isLoading: milestoneLoading } = useWorkItemMilestone(
    workspaceSlug,
    projectId ?? "",
    issueId ?? "",
    loadExisting && withMilestone
  );
  const { milestones } = useProjectMilestones(workspaceSlug, projectId ?? "", enabled && withMilestone);

  // a new task starts at Normal (Medium) priority, as on the Workplace form. Checked after every render, not once: the
  // modal resets its values right after this mounts (and again for "Create more"), within the same render, so the
  // watched priority reads "none" before and after. A task can't be saved without a priority anyway.
  useEffect(() => {
    if (!enabled || issueId) return;
    const priority = getValues("priority");
    if (!priority || priority === "none") setValue("priority", "medium");
  });

  useEffect(() => {
    if (!loadExisting || !taskDetail || (withExpectedTime && !estimate) || (withMilestone && milestoneLoading)) return;
    const expected = estimate?.expected_duration ?? null;
    setIssuePropertyValues({
      detail: taskDetail,
      expected_hours: expected ? String(Math.floor(expected / 60) || "") : "",
      expected_minutes: expected ? String(expected % 60 || "") : "",
      overdue_reason: estimate?.overdue_reason ?? "",
      milestone_id: withMilestone ? (existingMilestone?.id ?? null) : undefined,
      loaded_for: issueId,
    } satisfies TTaskDetailsFormValues);
  }, [
    loadExisting,
    taskDetail,
    estimate,
    withExpectedTime,
    withMilestone,
    milestoneLoading,
    existingMilestone,
    issueId,
    setIssuePropertyValues,
  ]);

  // moving the task to another project ("Related to"): the old project's milestone doesn't apply there
  const savedProjectId = issueId ? getIssueById(issueId)?.project_id : undefined;
  useEffect(() => {
    if (!savedProjectId || !projectId || projectId === savedProjectId) return;
    setIssuePropertyValues((previous) => {
      const current = readTaskDetailsForm(previous);
      return current.milestone_id ? { ...current, milestone_id: null } : previous;
    });
  }, [projectId, savedProjectId, setIssuePropertyValues]);

  if (!enabled) return null;

  const update = (patch: Partial<TTaskDetailsFormValues>) =>
    setIssuePropertyValues((previous) => ({ ...readTaskDetailsForm(previous), ...patch }));
  // a field's red outline goes away as soon as it's filled in
  const clearError = (key: keyof TTaskDetailsFormErrors) =>
    setIssuePropertyValueErrors((previous) => {
      if (!(key in previous)) return previous;
      const { [key]: _cleared, ...rest } = previous;
      return rest;
    });

  /** A Workplace field kept in task details (Type, Project phase, GIT URL, ...). */
  const detailField = (key: keyof TTaskDetail) => {
    const field = FIELD_BY_KEY[key];
    return (
      <Cell key={key}>
        <Label text={field.label} required={field.required} />
        <TaskDetailFieldInput
          field={field}
          value={values.detail[key]}
          options={options}
          onChange={(value) => {
            update({ detail: { ...values.detail, [key]: value } });
            clearError(key);
          }}
          mode="form"
          invalid={!!errors[key]}
        />
        <FieldError message={errors[key]} />
      </Cell>
    );
  };

  const assigneeField = (
    <Cell>
      <Label text="Assigned to" required />
      <div className={cn("rounded-md border-[0.5px]", errors.assignee_ids ? "border-danger-strong" : "border-subtle")}>
        {/* the work item's assignee or team: the same value as the "Assigned to" pill under the form */}
        <Controller
          control={control}
          name="assignee_ids"
          render={({ field: { value, onChange } }) => (
            <MemberSelect
              projectId={projectId ?? undefined}
              value={value?.[0] ?? null}
              onChange={(assigneeId) => {
                onChange(assigneeId ? [assigneeId] : []);
                if (getValues("assignee_team_id")) setValue("assignee_team_id", null);
                if (assigneeId) clearError("assignee_ids");
              }}
              assigneeTeam={{
                value: watch("assignee_team_id"),
                onChange: (teamId) => {
                  setValue("assignee_team_id", teamId);
                  if (!teamId) return;
                  onChange([]);
                  clearError("assignee_ids");
                },
              }}
              placeholder="Select a person or team"
              clearable
              clearLabel="No assignee"
              variant="select-md"
              className="w-full"
            />
          )}
        />
      </div>
      <FieldError message={errors.assignee_ids} />
    </Cell>
  );

  const priorityField = (
    <Cell>
      <Label text="Priority" required />
      <div className={cn("rounded-md border-[0.5px]", errors.priority ? "border-danger-strong" : "border-subtle")}>
        {/* the work item's priority: the same value as the priority pill under the form */}
        <Controller
          control={control}
          name="priority"
          render={({ field: { value, onChange } }) => {
            const selected = PRIORITY_OPTIONS.find((option) => option.key === value) ?? null;
            return (
              <Select<TPriorityOption>
                getValues={() => PRIORITY_OPTIONS}
                value={selected}
                onChange={(key) => {
                  onChange(key);
                  clearError("priority");
                }}
                getOptionValue={(option) => option.key}
                getOptionLabel={(option) => option.title}
                getOptionIcon={(option) => <PriorityIcon priority={option.key} className="size-3.5" />}
                showSearch={false}
                pinSelected={false}
              >
                <Select.Trigger<TPriorityOption> variant="select-md" className="w-full">
                  <span className="flex min-w-0 items-center gap-1.5 truncate text-left">
                    {selected ? (
                      <>
                        <PriorityIcon priority={selected.key} className="size-3.5" />
                        {selected.title}
                      </>
                    ) : (
                      <span className="text-placeholder">Select priority</span>
                    )}
                  </span>
                </Select.Trigger>
              </Select>
            );
          }}
        />
      </div>
      <FieldError message={errors.priority} />
    </Cell>
  );

  const statusField = (
    <Cell>
      <Label text="Status" required />
      <div className="rounded-md border-[0.5px] border-subtle">
        {/* the work item's status: the same value as the status pill under the form */}
        <Controller
          control={control}
          name="state_id"
          render={({ field: { value, onChange } }) => (
            <StateSelect
              // an empty status is the project's default one, as on the pill
              value={value || getProjectDefaultStateId(projectId)}
              onChange={(stateId) => {
                onChange(stateId);
                handleFormChange?.();
              }}
              projectId={projectId ?? undefined}
              variant="select-md"
              className="w-full"
            />
          )}
        />
      </div>
    </Cell>
  );

  const relatedToField = (
    <Cell>
      <Label text="Related to" required />
      <div className="rounded-md border-[0.5px] border-subtle">
        {/* the project: the same value as the project pill at the top of the form */}
        <Controller
          control={control}
          name="project_id"
          render={({ field: { value, onChange } }) => (
            <ProjectSelect
              value={value}
              onChange={(id) => {
                if (!id) return;
                onChange(id);
                handleFormChange?.();
              }}
              multiple={false}
              variant="select-md"
              filterOption={(id) => allowedProjectIds.includes(id)}
              disabled={isProjectSelectionDisabled}
              className="w-full"
            />
          )}
        />
      </div>
    </Cell>
  );

  const milestoneField = (
    <Cell>
      <Label text="Project milestone name" />
      <PicklistSelect
        options={(milestones ?? []).map((milestone) => ({ id: milestone.id, label: milestone.title }))}
        value={values.milestone_id ?? ""}
        onChange={(id) => update({ milestone_id: id || null })}
        placeholder="Select a milestone"
        mode="form"
      />
    </Cell>
  );

  const completionDateField = (
    <Cell>
      <Label text="Project task completion date" />
      <InputGroup size="md">
        <Input
          size="md"
          aria-label="Project task completion date"
          placeholder="Filled in when the task is completed"
          value={completedAt ? (renderFormattedDate(completedAt) ?? "") : ""}
          disabled
          readOnly
        />
      </InputGroup>
    </Cell>
  );

  const parentField = (
    <Cell>
      <Label text="Parent project task" />
      {/* the parent work item: the same value as the parent pill under the form */}
      <div className="flex items-center gap-1 rounded-md border-[0.5px] border-subtle pr-1">
        <button
          type="button"
          onClick={() => setParentModalOpen(true)}
          className="flex h-(--control-height-md) min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 text-left text-body-xs-regular hover:bg-layer-transparent-hover"
        >
          <ParentOutline className="size-3.5 shrink-0 text-tertiary" />
          {parent ? (
            <span className="truncate">
              <span className="text-tertiary">
                {parent.project__identifier}-{parent.sequence_id}
              </span>{" "}
              {parent.name}
            </span>
          ) : (
            <span className="truncate text-placeholder">
              {parentId ? "Parent task selected" : "Select a parent task"}
            </span>
          )}
        </button>
        {parentId && (
          <IconButton
            variant="ghost"
            size="sm"
            icon={<Icon icon={CloseOutline} />}
            aria-label="Remove parent task"
            onClick={() => {
              setValue("parent_id", null, { shouldDirty: true });
              handleFormChange?.();
            }}
          />
        )}
      </div>
      <ParentIssuesListModal
        isOpen={parentModalOpen}
        handleClose={() => setParentModalOpen(false)}
        onChange={(issue) => {
          setValue("parent_id", issue.id, { shouldDirty: true });
          setSelectedParentIssue(issue);
          handleFormChange?.();
        }}
        projectId={projectId ?? undefined}
        issueId={issueId}
      />
    </Cell>
  );

  const dateFields = (
    [
      { name: "start_date", label: "Start date", limit: { maxDate: targetDate ?? undefined } },
      { name: "target_date", label: "End date", limit: { minDate: startDate ?? undefined } },
    ] as const
  ).map(({ name, label, limit }) => (
    <Cell key={name}>
      <Label text={label} required />
      <div className={cn("rounded-md border-[0.5px]", errors[name] ? "border-danger-strong" : "border-subtle")}>
        <Controller
          control={control}
          name={name}
          render={({ field: { value, onChange } }) => (
            <DateSelect
              value={getDate(value) ?? null}
              onChange={(date) => {
                onChange(date ? renderFormattedPayloadDate(date) : null);
                if (date) clearError(name);
              }}
              {...limit}
              placeholder={`Select ${label.toLowerCase()}`}
              icon={<CalendarOutline />}
              weekStartsOn={userProfile?.start_of_the_week}
              clearable
              variant="select-md"
              className="w-full"
            />
          )}
        />
      </div>
      <FieldError message={errors[name]} />
    </Cell>
  ));

  const expectedTimeField = (
    <Cell>
      <Label text="Expected time" required />
      <div className="grid grid-cols-2 gap-2">
        <InputGroup size="md">
          <Input
            size="md"
            inputMode="numeric"
            placeholder="Hours"
            aria-label="Expected hours"
            aria-invalid={!!errors.expected_time || undefined}
            value={values.expected_hours}
            onChange={(e) => {
              update({ expected_hours: e.target.value.replace(/[^\d]/g, "") });
              clearError("expected_time");
            }}
          />
        </InputGroup>
        <InputGroup size="md">
          <Input
            size="md"
            inputMode="numeric"
            placeholder="Minutes"
            aria-label="Expected minutes"
            aria-invalid={!!errors.expected_time || undefined}
            value={values.expected_minutes}
            onChange={(e) => {
              update({ expected_minutes: e.target.value.replace(/[^\d]/g, "") });
              clearError("expected_time");
            }}
          />
        </InputGroup>
      </div>
      <FieldError message={errors.expected_time} />
    </Cell>
  );

  const overdueCommentsField = (
    <Cell>
      <Label text="Task overdue comments" />
      <TextAreaGroup resize="none">
        <TextArea
          size="md"
          surface="field"
          autoResize
          maxRows={4}
          aria-label="Task overdue comments"
          placeholder="Why the task is taking longer than expected"
          value={values.overdue_reason}
          onChange={(e) => update({ overdue_reason: e.target.value })}
        />
      </TextAreaGroup>
    </Cell>
  );

  // Grouped by what an employee fills in, in order: the task, its schedule, its links and code review, its description;
  // the optional extras folded away until needed. Steps down the left, fields on a 6-column grid: short fields three to
  // a row, links and notes wider (user's request, 4 Dec 2026). Every field of the Workplace form is still here.
  return (
    <div ref={layoutRef} className="variance-task-form flex w-full gap-6">
      <StepRail active={activeStep} onPick={pickStep} />
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <Section step={1}>
          <Cell wide>
            <Label text="Project task name" required />
            {titleField}
          </Cell>
          {relatedToField}
          {assigneeField}
          {statusField}
          {detailField("task_type")}
          {priorityField}
          {withMilestone && milestoneField}
        </Section>
        <Section step={2}>
          {/* dates and progress on one row; the expected time (hours and minutes) and, when editing, the completion
              date half a row each; the comments across */}
          {dateFields}
          {detailField("progress")}
          {withExpectedTime && <Span span={3}>{expectedTimeField}</Span>}
          {issueId && <Span span={3}>{completionDateField}</Span>}
          {withExpectedTime && <Span span={6}>{overdueCommentsField}</Span>}
        </Section>
        <Section step={3}>
          <Span span={4}>{detailField("git_url")}</Span>
          {detailField("create_code_review")}
          <Span span={6}>{detailField("code_review_url")}</Span>
          <Span span={6}>{detailField("code_review_comments")}</Span>
        </Section>
        <Section step={4}>
          <Cell wide>
            <Label text="Description" />
            {descriptionField}
          </Cell>
          <Span span={3}>{detailField("description_url")}</Span>
          <Span span={3}>{detailField("user_manual_url")}</Span>
        </Section>
        <Section step={5} collapsible open={moreOpen} onToggle={() => setMoreOpen((value) => !value)}>
          {detailField("project_phase")}
          {detailField("technology")}
          {detailField("requested_by_id")}
          <Span span={3}>{parentField}</Span>
          <Span span={3}>{detailField("build_version")}</Span>
          {detailField("bug_type")}
          {detailField("severity")}
          {detailField("environment")}
          <Span span={6}>{detailField("not_in_project_plan")}</Span>
        </Section>
      </div>
    </div>
  );
});
