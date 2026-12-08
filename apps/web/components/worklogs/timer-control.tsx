/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { Check, Clock, Pause, Timer } from "lucide-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Dialog, DialogActions, DialogBody, DialogContent, DialogMain, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@makeplane/propel/components/field";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { TextArea, TextAreaGroup } from "@makeplane/propel/components/text-area";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { CloseOutline, PlayOutline, StopOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { cn, renderFormattedDate, renderFormattedTime } from "@plane/utils";
// local imports
import { formatTimerClock, formatWorklogDuration, useWorklogTimer, worklogService } from "./helpers";
import type { TWorklogTimer } from "./types";
import { useRefreshTaskList } from "@/components/worklogs/use-refresh-task-list";

/** How saving the time log leaves the task, as in Workplace's Notes (required). */
type TClosingStatus = { key: "on_hold" | "completed"; label: string; hint: string };
const CLOSING_STATUSES: TClosingStatus[] = [
  { key: "on_hold", label: "On Hold", hint: "More work to do later" },
  { key: "completed", label: "Completed", hint: "The work is finished" },
];

/** Seconds on the timer, ticking every second while it runs. Corrects for client / server clock drift; time it stood
 * stopped before a Discard doesn't count. */
export const useTimerSeconds = (timer: TWorklogTimer | null) => {
  const [, setTick] = useState(0);
  // server time minus local time, captured whenever fresh timer data arrives
  const clockOffset = useMemo(
    () => (timer ? new Date(timer.server_now).getTime() - Date.now() : 0),
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [timer?.server_now]
  );
  useEffect(() => {
    if (!timer?.is_running) return;
    const interval = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(interval);
  }, [timer?.is_running]);
  if (!timer) return 0;
  if (!timer.is_running) return timer.elapsed_seconds;
  return (Date.now() + clockOffset - new Date(timer.started_at).getTime()) / 1000 - timer.paused_seconds;
};

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  /** may this member start a timer on this work item */
  canStart: boolean;
  /** called with the task's status after the timer changed it: In Progress on start, On Hold / Completed on save */
  onSaved: (issueStateId?: string) => void;
  /** smaller trigger for rows of the work item list */
  compact?: boolean;
  /** with `compact`: a "Start timer" button with its label instead of the play icon (Project Tasks' Timer column) */
  labelled?: boolean;
};

/** Start / Stop timer for a work item, shown next to "Manual Time". */
export function WorklogTimerControl(props: Props) {
  const { workspaceSlug, projectId, issueId, canStart, onSaved, compact = false, labelled = false } = props;
  const { timer, mutate } = useWorklogTimer(workspaceSlug);
  // a timer started, stopped, saved or discarded moves its task up the list on screen
  const refreshTaskList = useRefreshTaskList();
  const seconds = useTimerSeconds(timer);
  const [busy, setBusy] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);

  const isThisIssue = timer?.issue.id === issueId;
  const timerKey = timer ? `${timer.project.identifier}-${timer.issue.sequence_id}` : "";

  const start = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const started = await worklogService.startTimer(workspaceSlug, projectId, issueId);
      await mutate(started, { revalidate: false });
      // the server moved the task to In Progress: show its new status where it's on screen (as after a save)
      if (started.issue_state_id) onSaved(started.issue_state_id);
      refreshTaskList();
      setToast({ type: "success", title: "Timer started", message: "Press Stop when you finish." });
    } catch (err) {
      const data = (err ?? {}) as { error?: string; timer?: TWorklogTimer | null };
      if (data.timer) await mutate(data.timer, { revalidate: false });
      setToast({ type: "error", title: "Timer not started", message: data.error ?? "Please try again." });
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const stopped = await worklogService.stopTimer(workspaceSlug);
      // the Save time log dialog opens straight away; the task list reloads once it's saved or discarded (onClose
      // below) — reloading now would rebuild a list row and close the dialog before it shows (user's request,
      // 3 Dec 2026)
      setSaveOpen(true);
      await mutate(stopped, { revalidate: false });
    } catch (err) {
      const data = (err ?? {}) as { error?: string };
      setToast({ type: "error", title: "Timer not stopped", message: data.error ?? "Please try again." });
      void mutate();
    } finally {
      setBusy(false);
    }
  };

  // a timer runs (or waits for its note) on another work item
  if (timer && !isThisIssue) {
    if (!canStart) return null;
    if (compact) {
      const message = `Your timer is on ${timerKey}: ${timer.issue.name}. Stop it there before starting a new one.`;
      return (
        <Tooltip label={message}>
          <span className="inline-flex opacity-50">
            {labelled ? (
              <Button
                stretch="auto"
                variant="secondary"
                size="sm"
                label="Start timer"
                icon={<Icon icon={PlayOutline} />}
                onClick={() => {
                  setToast({ type: "info", title: "Timer already running", message });
                }}
              />
            ) : (
              <IconButton
                variant="ghost"
                size="sm"
                icon={<Icon icon={PlayOutline} />}
                aria-label="Start timer"
                onClick={() => {
                  setToast({ type: "info", title: "Timer already running", message });
                }}
              />
            )}
          </span>
        </Tooltip>
      );
    }
    return (
      <Tooltip label={`Your timer is on ${timerKey}: ${timer.issue.name}. Stop it there before starting a new one.`}>
        <Link
          href={`/${workspaceSlug}/browse/${timerKey}/`}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border-[0.5px] border-subtle px-2 text-caption-md-regular text-secondary hover:bg-layer-transparent-hover"
        >
          <span
            className={`size-2 rounded-full ${timer.is_running ? "animate-pulse bg-danger-primary" : "bg-warning-primary"}`}
          />
          <span className="font-medium tabular-nums">{formatTimerClock(seconds)}</span>
          <span>on {timerKey}</span>
        </Link>
      </Tooltip>
    );
  }

  // the timer on this work item
  if (timer && isThisIssue) {
    return (
      <>
        {labelled ? (
          // a list row's Timer column: one button, the clock inside it, so it fits the column
          timer.is_running ? (
            <Button
              stretch="auto"
              variant="danger"
              size="sm"
              label={`Stop ${formatTimerClock(seconds)}`}
              icon={<Icon icon={StopOutline} />}
              loading={busy}
              onClick={() => void stop()}
            />
          ) : (
            <Tooltip label={`Timer stopped at ${formatTimerClock(seconds)}: add a note to save the time`}>
              <span className="inline-flex">
                <Button stretch="auto" variant="primary" size="sm" label="Add note" onClick={() => setSaveOpen(true)} />
              </span>
            </Tooltip>
          )
        ) : (
          <div className="flex items-center gap-1.5">
            <span
              className="inline-flex h-7 items-center gap-1.5 rounded-md border-[0.5px] border-subtle px-2 text-caption-md-regular text-primary"
              aria-live="polite"
            >
              <span
                className={`size-2 rounded-full ${timer.is_running ? "animate-pulse bg-danger-primary" : "bg-warning-primary"}`}
              />
              <span className="font-medium tabular-nums">{formatTimerClock(seconds)}</span>
              {!timer.is_running && <span className="text-tertiary">stopped</span>}
            </span>
            {timer.is_running ? (
              <Button
                stretch="auto"
                variant="danger"
                size="sm"
                label="Stop"
                icon={<Icon icon={StopOutline} />}
                loading={busy}
                onClick={() => void stop()}
              />
            ) : (
              <Button stretch="auto" variant="primary" size="sm" label="Add note" onClick={() => setSaveOpen(true)} />
            )}
          </div>
        )}
        <SaveTimerModal
          open={saveOpen}
          workspaceSlug={workspaceSlug}
          timer={timer}
          onClose={async (result, resumed, issueStateId) => {
            setSaveOpen(false);
            if (result === "resumed") await mutate(resumed, { revalidate: false });
            if (result === "saved" || result === "discarded") await mutate(null, { revalidate: false });
            if (result === "saved") onSaved(issueStateId);
            if (result !== "closed") refreshTaskList();
          }}
        />
      </>
    );
  }

  if (!canStart) return null;
  if (compact && !labelled) {
    return (
      <Tooltip label="Start timer">
        <IconButton
          variant="secondary"
          size="sm"
          icon={<Icon icon={PlayOutline} />}
          aria-label="Start timer"
          loading={busy}
          onClick={() => void start()}
        />
      </Tooltip>
    );
  }
  return (
    <Button
      stretch="auto"
      variant="secondary"
      size="sm"
      label="Start timer"
      icon={<Icon icon={PlayOutline} />}
      loading={busy}
      onClick={() => void start()}
    />
  );
}

/** Shown after Stop: the time on the clock, the required note and how the task is left (On Hold or Completed, as in
 * Workplace). Saving logs the time; Discard takes the Stop back (the timer runs on). The × only closes the popup: the
 * timer stays stopped and Add note opens it again (user's design, 8 Dec 2026). Escape and clicks outside don't close
 * it, so a half-written note isn't lost by accident. */
export function SaveTimerModal(props: {
  open: boolean;
  workspaceSlug: string;
  timer: TWorklogTimer;
  /** `resumed` is the running timer after Discard; `issueStateId` the task's status after saving; `closed`: the × */
  onClose: (
    result: "saved" | "resumed" | "discarded" | "closed",
    resumed?: TWorklogTimer,
    issueStateId?: string
  ) => void;
}) {
  const { open, workspaceSlug, timer, onClose } = props;
  const [description, setDescription] = useState("");
  const [closingStatus, setClosingStatus] = useState<TClosingStatus | null>(null);
  const [error, setError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [saving, setSaving] = useState(false);
  const [resuming, setResuming] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setStatusError("");
    setClosingStatus(null);
  }, [open]);

  const end = timer.stopped_at ?? timer.server_now;
  const startTime = renderFormattedTime(timer.started_at, "12-hour");
  const endTime = renderFormattedTime(end, "12-hour");
  const startDay = renderFormattedDate(timer.started_at) ?? "";
  const sameDay = startDay === renderFormattedDate(end);
  const taskKey = `${timer.project.identifier}-${timer.issue.sequence_id}`;

  const save = async () => {
    if (saving) return;
    const missingNote = !description.trim();
    if (missingNote) setError("Describe the work completed or the changes you made.");
    if (!closingStatus) setStatusError("Pick a status: On Hold or Completed.");
    if (missingNote || !closingStatus) return;
    setSaving(true);
    try {
      const saved = await worklogService.saveTimer(workspaceSlug, description.trim(), closingStatus.key);
      setDescription("");
      setToast({
        type: "success",
        title: "Time logged",
        message: `${formatWorklogDuration(timer.duration)} saved. The task is now ${closingStatus.label}.`,
      });
      onClose("saved", undefined, saved.issue_state_id);
    } catch (err) {
      const data = (err ?? {}) as Record<string, string>;
      if (data.status) setStatusError(data.status);
      const message = data.description || data.status || data.error || "Something went wrong. Please try again.";
      if (!data.status) setError(message);
      setToast({ type: "error", title: "Time not logged", message });
    } finally {
      setSaving(false);
    }
  };

  // Discard takes the Stop back: the timer runs on from the time it had, the stopped time doesn't count
  const discard = async () => {
    if (resuming) return;
    setResuming(true);
    try {
      const { timer: resumed, reason } = await worklogService.resumeTimer(workspaceSlug);
      if (resumed) {
        setToast({
          type: "success",
          title: "Timer resumed",
          message: `Continuing from ${formatTimerClock(resumed.elapsed_seconds)}.`,
        });
        onClose("resumed", resumed);
      } else {
        setDescription("");
        setToast({
          type: "info",
          title: "Timer discarded",
          message: `${reason ?? ""} The timer can't continue, so it was removed. No time was logged.`.trim(),
        });
        onClose("discarded");
      }
    } catch (err) {
      const data = (err ?? {}) as { error?: string };
      setToast({ type: "error", title: "Timer not resumed", message: data.error ?? "Please try again." });
    } finally {
      setResuming(false);
    }
  };

  return (
    // Escape and clicks outside don't close it (the × does). Laid out after the user's design (8 Dec 2026): a slim
    // time strip, a roomy note box, then the status cards
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent size="md" density="compact">
        {/* header: what this is, which task, and the × */}
        <div className="flex items-start gap-3 border-b border-subtle p-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-danger-primary text-on-color shadow-raised-100">
            <Timer aria-hidden className="size-5" strokeWidth={2.25} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <DialogTitle>
              <span className="text-h5-bold text-primary">Save time log</span>
            </DialogTitle>
            <p className="flex min-w-0 items-center gap-2 text-body-xs-regular text-tertiary" title={timer.issue.name}>
              <span className="variance-timer-key shrink-0 rounded-md bg-layer-3 px-1.5 py-0.5 text-caption-md-semibold text-secondary">
                {taskKey}
              </span>
              <span className="truncate">{timer.issue.name}</span>
            </p>
          </div>
          <Tooltip label="Close: the timer stays stopped, Add note opens this again">
            <button
              type="button"
              aria-label="Close"
              onClick={() => onClose("closed")}
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-layer-3 text-secondary transition-colors hover:bg-layer-3-hover hover:text-primary"
            >
              <CloseOutline className="size-4" />
            </button>
          </Tooltip>
        </div>
        <DialogMain>
          {/* the body scrolls inside the popup when the window is short (zoom, small screens); header and buttons stay
              in view */}
          <DialogBody render={<div className="vertical-scrollbar scrollbar-sm" />}>
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              {/* the time on the clock, in a slim strip; when it started and stopped on the right (under it on a
                  narrow screen) */}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-accent-subtle bg-accent-subtle px-4 py-2.5">
                <div className="flex items-center gap-3">
                  <span className="tracking-wider flex items-center gap-1.5 text-caption-sm-semibold text-accent-primary uppercase">
                    <Clock aria-hidden className="size-3.5" strokeWidth={2.5} />
                    Time on the clock
                  </span>
                  <span className="text-h5-bold text-accent-primary tabular-nums">
                    {formatWorklogDuration(timer.duration)}
                  </span>
                </div>
                <span className="text-caption-md-regular text-tertiary tabular-nums">
                  {sameDay ? (
                    <>
                      <span className="font-semibold text-secondary">{startTime}</span> →{" "}
                      <span className="font-semibold text-secondary">{endTime}</span> · {startDay}
                    </>
                  ) : (
                    <>
                      {renderFormattedDate(timer.started_at, "MMM dd")},{" "}
                      <span className="font-semibold text-secondary">{startTime}</span> →{" "}
                      {renderFormattedDate(end, "MMM dd")},{" "}
                      <span className="font-semibold text-secondary">{endTime}</span>
                    </>
                  )}
                </span>
              </div>

              {/* 1. what: a roomy box; drag its corner for more, long notes scroll inside it */}
              <Field name="description" invalid={!!error}>
                <SaveStep number={1} title="What did you work on?" hint="Ctrl + Enter to save">
                  <div className="variance-timer-note">
                    <TextAreaGroup resize="vertical">
                      <TextArea
                        size="xl"
                        surface="field"
                        aria-label="Description / notes"
                        placeholder="Write a short summary of what you did, for example: fixed the login issue and tested it on mobile."
                        value={description}
                        onChange={(e) => {
                          setDescription(e.target.value);
                          setError("");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault();
                            void save();
                          }
                        }}
                      />
                    </TextAreaGroup>
                  </div>
                  {error ? (
                    <span className="text-caption-md-regular text-danger-primary">{error}</span>
                  ) : (
                    <span className="text-caption-md-regular text-tertiary">
                      Drag the corner to resize. Long notes scroll inside the box.
                    </span>
                  )}
                </SaveStep>
              </Field>

              {/* 2. how the task is left: two choices, one click each */}
              <Field name="status" invalid={!!statusError}>
                <SaveStep number={2} title="Where does the task stand now?">
                  <div role="radiogroup" aria-label="Status" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {CLOSING_STATUSES.map((option) => {
                      const active = closingStatus?.key === option.key;
                      const completed = option.key === "completed";
                      return (
                        <button
                          key={option.key}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            setClosingStatus(option);
                            setStatusError("");
                          }}
                          className={cn(
                            "flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition-colors",
                            active
                              ? completed
                                ? "border-success-strong bg-success-subtle"
                                : "border-warning-strong bg-warning-subtle"
                              : "border-subtle bg-surface-1 hover:bg-layer-transparent-hover"
                          )}
                        >
                          {/* the colour tile fills in once picked */}
                          <span
                            aria-hidden
                            className={cn(
                              "grid size-9 shrink-0 place-items-center rounded-lg transition-colors",
                              completed
                                ? active
                                  ? "bg-success-primary text-on-color"
                                  : "bg-success-subtle text-success-primary"
                                : active
                                  ? "bg-warning-primary text-on-color"
                                  : "bg-warning-subtle text-warning-primary"
                            )}
                          >
                            {completed ? (
                              <Check className="size-4" strokeWidth={3} />
                            ) : (
                              <Pause className="size-4" fill="currentColor" strokeWidth={2} />
                            )}
                          </span>
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-body-sm-semibold text-primary">{option.label}</span>
                            <span className="truncate text-caption-md-regular text-tertiary">{option.hint}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {statusError && <span className="text-caption-md-regular text-danger-primary">{statusError}</span>}
                </SaveStep>
              </Field>
              <button type="submit" className="hidden" tabIndex={-1} />
            </form>
          </DialogBody>
        </DialogMain>
        <DialogActions render={<div className="bg-layer-1" />}>
          <div className="flex w-full items-center gap-3">
            {/* Discard takes the Stop back: the timer keeps running */}
            <Tooltip label="Takes the Stop back: the timer keeps running and nothing is logged">
              <span className="variance-bold-action inline-flex">
                <Button
                  stretch="auto"
                  variant="danger-outline"
                  size="lg"
                  label="Discard"
                  loading={resuming}
                  onClick={() => void discard()}
                />
              </span>
            </Tooltip>
            {/* what will be logged, at a glance next to the button */}
            <span className="ml-auto flex min-w-0 items-center gap-2 text-body-xs-regular text-tertiary">
              <span className="hidden sm:inline">Logging</span>
              <span className="rounded-full border border-accent-subtle bg-accent-subtle px-2.5 py-0.5 text-caption-md-semibold text-accent-primary tabular-nums">
                {formatWorklogDuration(timer.duration)}
              </span>
            </span>
            <span className="variance-bold-action variance-raised-action inline-flex shrink-0">
              <Button
                stretch="auto"
                variant="primary"
                size="lg"
                label="Save time log"
                loading={saving}
                onClick={() => void save()}
              />
            </span>
          </div>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
/** One step of the Save time log popup: a card with its number in a small circle, the question, and an optional hint
 * chip on the right (hidden on phones). */
function SaveStep(props: { number: number; title: string; hint?: string; children: ReactNode }) {
  const { number, title, hint, children } = props;
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-subtle bg-surface-1 p-4">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-subtle text-caption-md-semibold text-accent-primary"
        >
          {number}
        </span>
        <h3 className="min-w-0 flex-1 text-body-sm-semibold text-primary">{title}</h3>
        {hint && (
          <span className="hidden shrink-0 rounded-md bg-layer-3 px-2 py-0.5 text-caption-sm-medium text-secondary sm:inline">
            {hint}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}
