/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Dialog, DialogActions, DialogBody, DialogContent, DialogMain, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { TextArea, TextAreaGroup } from "@makeplane/propel/components/text-area";
import {
  CalendarOutline,
  ChevronRightOutline,
  ClockOutline,
  CloseOutline,
  MoonOutline,
  TimeTrackingOutline,
} from "@makeplane/propel/icons";
import { DateSelect } from "@plane/blocks/property-select";
import { setToast } from "@plane/blocks/toast";
import { cn } from "@plane/utils";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useUserProfile } from "@/hooks/store/user";
// local imports
import { formatWorklogDuration, pad, toNumber, worklogService } from "./helpers";
import { HOURS_TYPE_OPTIONS, hoursTypeLabel } from "./types";
import type { THoursType, TWorklog } from "./types";

type Props = {
  open: boolean;
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  /** edit mode when set */
  worklog?: TWorklog | null;
  /** `issueStateId`: the task's status after new time was logged */
  onClose: (saved: boolean, issueStateId?: string) => void;
};

type TErrors = Partial<
  Record<"started_at" | "ended_at" | "duration" | "description" | "hours_type" | "status" | "error", string>
>;

/** The end may run this far past the clock (matches the server's allowance for device drift). */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const toTimeValue = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** Local date + "HH:MM" -> Date, or null until both are picked. */
const combine = (date: Date | null, time: string): Date | null => {
  if (!date || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
};

/** Whole minutes from start to end, or null when the range isn't usable yet. */
const spanMinutes = (start: Date | null, end: Date | null) =>
  start && end && end > start ? Math.floor((end.getTime() - start.getTime()) / 60000) : null;

const clock = (date: Date) => date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/**
 * One step of the popup: a numbered card whose number turns into a tick once the step is filled in, so it's plain what
 * is left to do (user's request, 7 Dec 2026).
 */
function Step(props: { number: number; title: string; done: boolean; hint?: string; children: React.ReactNode }) {
  const { number, title, done, hint, children } = props;
  return (
    <section className="flex flex-col gap-3 rounded-xl border-[0.5px] border-subtle bg-layer-1 p-3.5">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-full text-caption-md-semibold transition-colors",
            done ? "bg-success-primary text-on-color" : "bg-accent-subtle text-accent-primary"
          )}
        >
          {done ? (
            <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            number
          )}
        </span>
        <h3 className="text-body-sm-semibold text-primary">{title}</h3>
        {hint && <span className="ml-auto hidden text-caption-md-regular text-tertiary sm:inline">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

export function LogWorkModal(props: Props) {
  const { open, workspaceSlug, projectId, issueId, worklog, onClose } = props;
  const isEdit = !!worklog;
  const { data: userProfile } = useUserProfile();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getProjectById } = useProject();
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [startTime, setStartTime] = useState("");
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [endTime, setEndTime] = useState("");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const [description, setDescription] = useState("");
  // Workplace's Hours Type: Regular Hours unless it's extra time (user's request, 4 Dec 2026)
  const [hoursType, setHoursType] = useState<THoursType>("regular");
  const [errors, setErrors] = useState<TErrors>({});
  const [saving, setSaving] = useState(false);
  // an entry's fields as opened: what isn't changed is kept exactly (a timer's seconds, its exact start and end)
  const opened = useRef({ startTime: "", endTime: "", startDay: 0, endDay: 0, hours: "", minutes: "" });

  useEffect(() => {
    if (!open) return;
    const started = worklog?.started_at ? new Date(worklog.started_at) : null;
    const ended = worklog?.ended_at ? new Date(worklog.ended_at) : null;
    // entries logged before start / end were asked for keep the day they were logged on
    const fallbackDay = startOfDay(worklog ? new Date(worklog.created_at) : new Date());
    setStartDate(started ? startOfDay(started) : fallbackDay);
    setStartTime(started ? toTimeValue(started) : "");
    setEndDate(ended ? startOfDay(ended) : fallbackDay);
    setEndTime(ended ? toTimeValue(ended) : "");
    // whole hours and minutes in the fields; a timer's extra seconds stay unless the time is changed
    const openedHours = worklog ? String(Math.floor(worklog.duration / 60) || "") : "";
    const openedMinutes = worklog ? String(Math.floor(worklog.duration % 60) || "") : "";
    setHours(openedHours);
    setMinutes(openedMinutes);
    setDescription(worklog?.description ?? "");
    setHoursType(worklog?.hours_type ?? "regular");
    setErrors({});
    opened.current = {
      startTime: started ? toTimeValue(started) : "",
      endTime: ended ? toTimeValue(ended) : "",
      startDay: (started ? startOfDay(started) : fallbackDay).getTime(),
      endDay: (ended ? startOfDay(ended) : fallbackDay).getTime(),
      hours: openedHours,
      minutes: openedMinutes,
    };
  }, [open, worklog]);

  // editing: only what was changed is sent, so the rest stays exactly as it was
  const timesChanged =
    !worklog ||
    startTime !== opened.current.startTime ||
    endTime !== opened.current.endTime ||
    (startDate?.getTime() ?? 0) !== opened.current.startDay ||
    (endDate?.getTime() ?? 0) !== opened.current.endDay;
  const durationChanged = !worklog || hours !== opened.current.hours || minutes !== opened.current.minutes;

  const start = combine(startDate, startTime);
  const end = combine(endDate, endTime);
  const span = spanMinutes(start, end);

  /** Apply a start / end change and fill the time spent with the new gap. */
  const updateRange = (next: {
    startDate?: Date | null;
    startTime?: string;
    endDate?: Date | null;
    endTime?: string;
  }) => {
    const nextStartDate = next.startDate !== undefined ? next.startDate : startDate;
    const nextStartTime = next.startTime ?? startTime;
    let nextEndDate = next.endDate !== undefined ? next.endDate : endDate;
    const nextEndTime = next.endTime ?? endTime;
    // moving the start past the end's day most likely means the end should follow it
    if (next.startDate && nextEndDate && next.startDate > nextEndDate) nextEndDate = next.startDate;
    setStartDate(nextStartDate);
    setStartTime(nextStartTime);
    setEndDate(nextEndDate);
    setEndTime(nextEndTime);

    const nextSpan = spanMinutes(combine(nextStartDate, nextStartTime), combine(nextEndDate, nextEndTime));
    if (nextSpan !== null && nextSpan > 0) {
      setHours(String(Math.floor(nextSpan / 60) || ""));
      setMinutes(String(nextSpan % 60 || ""));
    }
    setErrors({});
  };

  const validate = (): { duration: number; start: Date; end: Date } | null => {
    const next: TErrors = {};
    if (!start) next.started_at = "Pick the date and time you started.";
    if (!end) next.ended_at = "Pick the date and time you finished.";
    // the stored start and end (to the second) are checked by the server; only new ones are checked here
    if (timesChanged && start && end && end <= start) next.ended_at = "The end must be after the start.";
    else if (timesChanged && end && end.getTime() > Date.now() + CLOCK_SKEW_MS)
      next.ended_at = "You can't log time that hasn't happened yet.";

    const h = toNumber(hours);
    const m = toNumber(minutes);
    if (!durationChanged || !start || !end) {
      // unchanged: the entry keeps its exact time (seconds included); no From / To yet: their own message says so,
      // the time spent follows from them
    } else if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0)
      next.duration = "Enter whole numbers for hours and minutes.";
    else if (m > 59) next.duration = "Minutes must be between 0 and 59.";
    else if (h > 999) next.duration = "Hours can't be more than 999.";
    else if (h * 60 + m < 1) next.duration = "Enter the time you spent.";
    else if (timesChanged && span !== null && h * 60 + m > span)
      next.duration = `The time can't be more than the ${formatWorklogDuration(span)} between start and end.`;

    if (!description.trim()) next.description = "Add a note about the work you did.";

    setErrors(next);
    if (Object.keys(next).length || !start || !end) return null;
    return { duration: h * 60 + m, start, end };
  };

  const save = async () => {
    const valid = validate();
    if (!valid || saving) return;
    setSaving(true);
    try {
      const payload = {
        duration: valid.duration,
        description: description.trim(),
        started_at: valid.start.toISOString(),
        ended_at: valid.end.toISOString(),
      };
      let issueStateId: string | undefined;
      if (worklog) {
        // only what changed, so a timer entry keeps its exact seconds and its exact start and end
        await worklogService.update(workspaceSlug, projectId, issueId, worklog.id, {
          description: payload.description,
          hours_type: hoursType,
          ...(durationChanged ? { duration: payload.duration } : {}),
          ...(timesChanged ? { started_at: payload.started_at, ended_at: payload.ended_at } : {}),
        });
      } else {
        // manual time leaves the task's status as it is (the Status choice was taken out, user's request
        // 4 Dec 2026); the timer's Stop still asks
        const created = await worklogService.create(workspaceSlug, projectId, issueId, {
          ...payload,
          hours_type: hoursType,
        });
        issueStateId = created.issue_state_id;
      }
      setToast({
        type: "success",
        title: isEdit ? "Worklog updated" : "Time logged",
        message: "",
      });
      onClose(true, issueStateId);
    } catch (err) {
      const data = (err ?? {}) as TErrors;
      setErrors(data);
      const message =
        data.started_at ||
        data.ended_at ||
        data.duration ||
        data.description ||
        data.hours_type ||
        data.status ||
        data.error ||
        "Something went wrong. Please try again.";
      setToast({ type: "error", title: isEdit ? "Worklog not updated" : "Time not logged", message });
    } finally {
      setSaving(false);
    }
  };

  // the task the time is for, shown under the title so it's clear where the time goes
  const task = getIssueById(issueId);
  const taskIdentifier = task ? `${getProjectById(projectId)?.identifier ?? ""}-${task.sequence_id}` : "";

  // what Time spent shows: the gap between Start and End, or an entry's own time while its times aren't changed
  const shownMinutes = worklog && !timesChanged ? worklog.duration : (span ?? 0);
  const summaryDay = start ? start.toLocaleDateString([], { weekday: "short", day: "2-digit", month: "short" }) : "";
  const whenDone = !!(start && end && span !== null && span > 0) && !errors.started_at && !errors.ended_at;
  const timeDone = shownMinutes > 0 && !errors.duration;
  const noteDone = !!description.trim();

  // a fade over the bottom of the form while more is below it (short screens), so nobody misses the last fields
  const bodyRef = useRef<HTMLDivElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const checkMoreBelow = () => {
    const body = bodyRef.current;
    setMoreBelow(!!body && body.scrollHeight - body.scrollTop - body.clientHeight > 8);
  };
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(checkMoreBelow, 50);
    window.addEventListener("resize", checkMoreBelow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", checkMoreBelow);
    };
  });

  const renderMoment = (
    label: string,
    field: "started_at" | "ended_at",
    date: Date | null,
    time: string,
    onDate: (date: Date | null) => void,
    onTime: (time: string) => void
  ) => (
    <Field name={field} invalid={!!errors[field]}>
      <div className="flex min-w-0 flex-col gap-1.5">
        <FieldLabel size="md" inset={false} required>
          {label}
        </FieldLabel>
        <div className="variance-moment-field">
          <div
            className={cn(
              "min-w-0 rounded-md border-[0.5px] bg-surface-1",
              errors[field] ? "border-danger-strong" : "border-subtle"
            )}
          >
            <DateSelect
              variant="select-md"
              value={date}
              onChange={onDate}
              maxDate={new Date()}
              placeholder="Pick a date"
              icon={<CalendarOutline />}
              weekStartsOn={userProfile?.start_of_the_week}
            />
          </div>
          <InputGroup size="md">
            <Input
              size="md"
              type="time"
              aria-label={`${label} time`}
              value={time}
              onChange={(e) => onTime(e.target.value)}
            />
          </InputGroup>
        </div>
        {errors[field] && <span className="text-caption-md-regular text-danger-primary">{errors[field]}</span>}
      </div>
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose(false)}>
      {/* wide enough for each date in full next to its time; on phones and short screens it fits the screen and its
          form scrolls (styles/globals.css) with the buttons always in view */}
      <DialogContent size="lg" density="compact">
        {/* header: what this is, and which task */}
        <div className="flex items-start gap-3 border-b-[0.5px] border-subtle bg-layer-1 px-4 py-3.5 sm:px-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-primary text-on-color shadow-raised-100">
            <TimeTrackingOutline className="size-5" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {/* "Manual Time", bold, as the button that opens it (user's request, 8 Dec 2026) */}
            <DialogTitle>{isEdit ? "Edit worklog" : <span className="font-bold">Manual Time</span>}</DialogTitle>
            <p className="truncate text-body-xs-regular text-tertiary" title={task?.name}>
              {task ? (
                <>
                  <span className="rounded-sm bg-layer-3 px-1 py-px font-medium text-secondary tabular-nums">
                    {taskIdentifier}
                  </span>{" "}
                  {task.name}
                </>
              ) : isEdit && worklog?.timesheet_no ? (
                worklog.timesheet_no
              ) : (
                "Record the time you spent on this task."
              )}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => onClose(false)}
            className="grid size-8 shrink-0 place-items-center rounded-md text-tertiary transition-colors hover:bg-layer-transparent-hover hover:text-primary"
          >
            <CloseOutline className="size-4" />
          </button>
        </div>
        <DialogMain>
          {/* the form scrolls inside the popup when the screen is short (zoom, laptops, phones); header and buttons stay
              in view, and a fade at the bottom shows there's more */}
          <DialogBody
            render={
              <div ref={bodyRef} onScroll={checkMoreBelow} className="vertical-scrollbar relative scrollbar-sm" />
            }
          >
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              {/* 1. when */}
              <Step number={1} title="When did you work?" done={whenDone}>
                <div className="variance-moment-row">
                  {renderMoment(
                    "Start",
                    "started_at",
                    startDate,
                    startTime,
                    (date) => updateRange({ startDate: date }),
                    (time) => updateRange({ startTime: time })
                  )}
                  <ChevronRightOutline className="mt-8 hidden size-4 text-placeholder sm:block" />
                  {renderMoment(
                    "End",
                    "ended_at",
                    endDate,
                    endTime,
                    (date) => updateRange({ endDate: date }),
                    (time) => updateRange({ endTime: time })
                  )}
                </div>
                {/* what was picked, in words */}
                <div
                  className={cn(
                    "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-3 py-1.5 text-body-xs-regular",
                    whenDone ? "bg-accent-subtle text-secondary" : "bg-surface-1 text-tertiary"
                  )}
                >
                  {whenDone && start && end && span !== null ? (
                    <>
                      <span className="text-body-sm-semibold text-accent-primary tabular-nums">
                        {formatWorklogDuration(span)}
                      </span>
                      <span className="text-placeholder">·</span>
                      <span className="tabular-nums">
                        {clock(start)} → {clock(end)}
                      </span>
                      <span className="text-placeholder">·</span>
                      <span>{summaryDay}</span>
                    </>
                  ) : (
                    "Pick when you started and finished."
                  )}
                </div>
              </Step>

              {/* 2. how much, and what kind */}
              <Step number={2} title="Time spent and hours type" done={timeDone}>
                {/* one row: the time worked (from Start and End, not typed in) and the two hours types, the same height
                    and lined up (user's request, 7 Dec 2026); on phones the time above the two choices */}
                <div className="variance-spent-row">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="truncate text-caption-md-medium text-tertiary">
                      Time spent <span className="font-normal text-placeholder">· from Start and End</span>
                    </span>
                    <div
                      aria-live="polite"
                      className={cn(
                        "flex h-12 items-center gap-2.5 rounded-lg border-[0.5px] px-3.5",
                        shownMinutes > 0 ? "border-accent-strong bg-accent-subtle" : "border-subtle bg-surface-1"
                      )}
                    >
                      <ClockOutline
                        className={cn("size-5 shrink-0", shownMinutes > 0 ? "text-accent-primary" : "text-placeholder")}
                      />
                      <span
                        className={cn(
                          "text-body-md-semibold tabular-nums",
                          shownMinutes > 0 ? "text-accent-primary" : "text-placeholder"
                        )}
                      >
                        {shownMinutes > 0 ? formatWorklogDuration(shownMinutes) : "0h 0m"}
                      </span>
                    </div>
                  </div>
                  <Field name="hours_type" invalid={!!errors.hours_type}>
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <span className="text-caption-md-medium text-tertiary">
                        Hours type <span className="text-danger-primary">*</span>
                      </span>
                      {/* two choices, one click each, the chosen one clearly marked */}
                      <div role="radiogroup" aria-label="Hours type" className="grid grid-cols-2 gap-2">
                        {HOURS_TYPE_OPTIONS.map((option) => {
                          const active = hoursType === option.key;
                          const extra = option.key === "extra";
                          return (
                            <button
                              key={option.key}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => {
                                setHoursType(option.key);
                                setErrors((prev) => ({ ...prev, hours_type: undefined }));
                              }}
                              className={cn(
                                "flex h-12 min-w-0 items-center gap-2 rounded-lg border-[0.5px] px-2.5 text-left transition-colors sm:gap-2.5 sm:px-3",
                                active
                                  ? extra
                                    ? "border-warning-strong bg-warning-subtle"
                                    : "border-accent-strong bg-accent-subtle"
                                  : "border-subtle bg-surface-1 hover:bg-layer-transparent-hover"
                              )}
                            >
                              <span
                                aria-hidden
                                className={cn(
                                  "grid size-4 shrink-0 place-items-center rounded-full border",
                                  active
                                    ? extra
                                      ? "border-warning-strong bg-warning-primary"
                                      : "border-accent-strong bg-accent-primary"
                                    : "border-strong"
                                )}
                              >
                                {active && <span className="size-1.5 rounded-full bg-white" />}
                              </span>
                              <span className="flex min-w-0 flex-col">
                                <span
                                  className={cn(
                                    "flex items-center gap-1 truncate text-body-xs-semibold",
                                    active ? (extra ? "text-warning-primary" : "text-accent-primary") : "text-primary"
                                  )}
                                >
                                  {extra ? (
                                    <MoonOutline className="hidden size-3 shrink-0 sm:block" />
                                  ) : (
                                    <ClockOutline className="hidden size-3 shrink-0 sm:block" />
                                  )}
                                  {option.label}
                                </span>
                                <span className="hidden truncate text-caption-sm-regular text-tertiary sm:block">
                                  {extra ? "Beyond working hours" : "Within working hours"}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </Field>
                </div>
                {(errors.duration || errors.hours_type) && (
                  <span className="text-caption-md-regular text-danger-primary">
                    {errors.duration ?? errors.hours_type}
                  </span>
                )}
              </Step>

              {/* 3. what */}
              <Field name="description" invalid={!!errors.description}>
                <Step number={3} title="What did you work on?" done={noteDone} hint="Ctrl+Enter to save">
                  <TextAreaGroup resize="none">
                    <TextArea
                      size="lg"
                      surface="field"
                      autoResize
                      maxRows={8}
                      aria-label="Note"
                      placeholder="A short note, e.g. Fixed the login redirect and tested it on staging"
                      value={description}
                      onChange={(e) => {
                        setDescription(e.target.value);
                        setErrors((prev) => ({ ...prev, description: undefined }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                          e.preventDefault();
                          void save();
                        }
                      }}
                    />
                  </TextAreaGroup>
                  {errors.description && (
                    <span className="text-caption-md-regular text-danger-primary">{errors.description}</span>
                  )}
                </Step>
              </Field>
              <button type="submit" className="hidden" tabIndex={-1} />
            </form>
            {moreBelow && (
              <div
                aria-hidden
                className="pointer-events-none sticky bottom-0 -mt-10 h-10 bg-gradient-to-t from-surface-1 to-transparent"
              />
            )}
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
            {/* what will be logged, at a glance next to the button */}
            <span className="min-w-0 truncate text-body-xs-regular text-tertiary sm:mr-auto">
              {shownMinutes > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  {isEdit ? "Saving" : "Logging"}
                  <span className="rounded-full bg-accent-subtle px-2 py-0.5 text-caption-md-semibold text-accent-primary tabular-nums">
                    {formatWorklogDuration(shownMinutes)}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-caption-md-medium",
                      hoursType === "extra" ? "bg-warning-subtle text-warning-primary" : "bg-layer-3 text-secondary"
                    )}
                  >
                    {hoursTypeLabel(hoursType)}
                  </span>
                </span>
              ) : (
                "Fill in the steps above to log your time."
              )}
            </span>
            <div className="flex gap-2 [&>*]:flex-1 sm:[&>*]:flex-none">
              <Button stretch="auto" variant="secondary" size="md" label="Cancel" onClick={() => onClose(false)} />
              <Button
                stretch="auto"
                variant="primary"
                size="md"
                label={isEdit ? "Save changes" : "Save Manual Time"}
                loading={saving}
                onClick={() => void save()}
              />
            </div>
          </div>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteWorklogModal(props: {
  open: boolean;
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  worklog: TWorklog | null;
  onClose: (deleted: boolean) => void;
  /** how to delete it, when not through the task (the Time Sheet deletes at workspace level) */
  removeEntry?: (worklog: TWorklog) => Promise<void>;
}) {
  const { open, workspaceSlug, projectId, issueId, worklog, onClose, removeEntry } = props;
  const [deleting, setDeleting] = useState(false);

  const remove = async () => {
    if (!worklog || deleting) return;
    setDeleting(true);
    try {
      await (removeEntry ? removeEntry(worklog) : worklogService.remove(workspaceSlug, projectId, issueId, worklog.id));
      setToast({ type: "success", title: "Worklog deleted", message: "" });
      onClose(true);
    } catch (err) {
      const data = (err ?? {}) as Record<string, string>;
      setToast({ type: "error", title: "Worklog not deleted", message: data.error ?? "" });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose(false)}>
      <DialogContent size="sm">
        <div className="px-5 pt-5">
          <DialogTitle>Delete time entry{worklog?.timesheet_no ? ` ${worklog.timesheet_no}` : ""}?</DialogTitle>
        </div>
        <DialogMain>
          <p className="px-5 py-4 text-body-sm-regular text-secondary">
            {worklog ? `${formatWorklogDuration(worklog.duration)} of logged time ` : "The logged time "}
            will be removed from the project task, the Time Sheet and all reports. The task&apos;s History keeps a note
            of what was deleted and by whom. This can&apos;t be undone.
          </p>
        </DialogMain>
        <DialogActions>
          <Button stretch="auto" variant="secondary" size="md" label="Cancel" onClick={() => onClose(false)} />
          <Button
            stretch="auto"
            variant="danger"
            size="md"
            label="Delete"
            loading={deleting}
            onClick={() => void remove()}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
