/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment, useEffect, useRef, useState } from "react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { setToast } from "@plane/blocks/toast";
import { cn, renderFormattedDate, renderFormattedTime } from "@plane/utils";
import { Dialog, DialogActions, DialogContent, DialogMain, DialogTitle } from "@/components/ui/dialog";
// services
import { TimesheetService } from "@/services/timesheet.service";
// local imports
import type { TTimesheetImportResult, TTimesheetImportRow } from "./types";

const timesheetService = new TimesheetService();

// the Time Sheet's export columns, so an export (or Workplace's Time Sheet export) imports as it is
const TEMPLATE_CSV = [
  "Date Start,Date End,Time Start,Time End,Duration,Task ID,Project Task,Project,Email,Hours Type,Description",
  "01-12-2026,01-12-2026,10:00 AM,01:30 PM,,PRO12-34,,,,Regular Hours,Built the login page",
  '02-12-2026,,07:00 PM,09:00 PM,1h 30m,,Code Review - Login page,Variance Website,,Extra Hours,"Reviewed the merge request"',
].join("\n");

const STATUS: Record<TTimesheetImportRow["status"], { label: string; className: string }> = {
  ready: { label: "Ready", className: "bg-success-subtle text-success-primary" },
  imported: { label: "Imported", className: "bg-success-subtle text-success-primary" },
  duplicate: { label: "Already there", className: "bg-layer-3 text-secondary" },
  error: { label: "Problem", className: "bg-danger-subtle text-danger-primary" },
};
// problems first, so they're seen without scrolling
const ORDER = { error: 0, duplicate: 1, ready: 2, imported: 2 };

type TImportProblem = { error: string; hint?: string };

/** What went wrong and what to do, from the server's answer; or why there's no answer at all. */
const problemOf = (err: unknown, step: "checked" | "imported"): TImportProblem => {
  const refused = err as { error?: string; hint?: string } | undefined;
  if (refused?.error) return { error: refused.error, hint: refused.hint };
  return {
    error: `The file couldn't be ${step}: the server didn't answer${step === "imported" ? ", so nothing was imported" : ""}. Your connection may have dropped, or the file may be too large to send.`,
    hint: "Check your connection and try again. If the file is large, split it into smaller files.",
  };
};

const plural = (count: number, word: string) =>
  `${count} ${count === 1 ? word : `${word === "entry" ? "entries" : `${word}s`}`}`;

/**
 * Time Sheet › Actions › Import: a CSV or Excel file of time entries. Choosing the file checks every row first (nothing
 * saved) and shows what will happen to each; Import then saves the rows that are ready. Each is a normal time entry,
 * so the task's Worklogs, the Time Sheet, Reports and Attendance count it at once.
 */
export function ImportTimesheetDialog(props: {
  workspaceSlug: string;
  /** a project's Time Sheet: only that project's tasks */
  projectId?: string;
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const { workspaceSlug, projectId, open, onClose, onImported } = props;
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<TTimesheetImportResult | null>(null);
  const [problem, setProblem] = useState<TImportProblem | null>(null);
  const [busy, setBusy] = useState<"checking" | "importing" | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setPreview(null);
    setProblem(null);
  }, [open]);

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE_CSV], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "timesheet-import-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const check = async (picked: File) => {
    setFile(picked);
    setPreview(null);
    setProblem(null);
    setBusy("checking");
    try {
      setPreview(await timesheetService.importEntries(workspaceSlug, picked, { dryRun: true, projectId }));
    } catch (err) {
      setProblem(problemOf(err, "checked"));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!file) return;
    setBusy("importing");
    try {
      const result = await timesheetService.importEntries(workspaceSlug, file, { dryRun: false, projectId });
      setToast({ type: "success", title: "Time entries imported", message: result.message });
      onImported();
    } catch (err) {
      const refused = (err ?? {}) as Partial<TTimesheetImportResult>;
      setProblem(problemOf(err, "imported"));
      if (refused.rows && refused.counts) setPreview(refused as TTimesheetImportResult);
    } finally {
      setBusy(null);
    }
  };

  const ready = preview?.counts.ready ?? 0;
  // a copy, sorted
  // oxlint-disable-next-line unicorn/no-array-sort
  const rows = preview ? [...preview.rows].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.row - b.row) : [];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent size="xl">
        <div className="px-5 pt-5">
          <DialogTitle>Import time entries</DialogTitle>
        </div>
        <DialogMain>
          <div className="flex flex-col gap-4 px-5 py-4 text-body-xs-regular text-secondary">
            <div className="flex flex-col gap-1.5">
              <p>
                A <span className="font-medium text-primary">.csv</span> or{" "}
                <span className="font-medium text-primary">.xlsx</span> file with a header row (the Time Sheet&apos;s
                own export works as it is):
              </p>
              <ul className="list-disc space-y-0.5 pl-4">
                <li>
                  <span className="font-medium text-primary">Date Start</span>,{" "}
                  <span className="font-medium text-primary">Time Start</span>,{" "}
                  <span className="font-medium text-primary">Time End</span>: 01-12-2026 or 2026-12-01, 10:30 AM or
                  10:30 (your time zone). Date End is optional.
                </li>
                <li>
                  <span className="font-medium text-primary">Task ID</span> (such as PRO12-34), or{" "}
                  <span className="font-medium text-primary">Project Task</span> with its name and optionally Project
                </li>
                <li>
                  <span className="font-medium text-primary">Description</span>: a note about the work done
                </li>
                <li>
                  Optional: <span className="font-medium text-primary">Duration</span> (such as 1h 30m; the whole time
                  between start and end without it), <span className="font-medium text-primary">Hours Type</span>{" "}
                  (Regular Hours or Extra Hours; Regular without it), and{" "}
                  <span className="font-medium text-primary">Email</span> or Submitted For when it&apos;s someone
                  else&apos;s time (HR, admins, and Project Managers for their team)
                </li>
              </ul>
              <p>
                You&apos;ll see what happens to each row before anything is saved. Entries already in the Time Sheet are
                skipped.
              </p>
              <div>
                <Button
                  stretch="auto"
                  variant="ghost"
                  size="sm"
                  label="Download the template"
                  onClick={downloadTemplate}
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <input
                ref={inputRef}
                id="timesheet-import-file"
                type="file"
                accept=".csv,.xlsx"
                className="hidden"
                onChange={(event) => {
                  const picked = event.target.files?.[0];
                  event.target.value = "";
                  if (picked) void check(picked);
                }}
              />
              <Button
                stretch="auto"
                variant="secondary"
                size="md"
                label={file ? "Choose another file" : "Choose file"}
                disabled={!!busy}
                onClick={() => inputRef.current?.click()}
              />
              <span className="min-w-0 truncate text-primary">{file?.name ?? "No file chosen"}</span>
              {busy === "checking" && <span className="text-tertiary">Checking the rows…</span>}
            </div>

            {problem && (
              <div role="alert" className="flex flex-col gap-1 rounded-md bg-danger-subtle px-3 py-2">
                <p className="font-medium text-danger-primary">{problem.error}</p>
                {problem.hint && (
                  <p className="text-primary">
                    <span className="font-medium">How to fix: </span>
                    {problem.hint}
                  </p>
                )}
              </div>
            )}

            {preview && (
              <div className="flex flex-col gap-2">
                <p className="text-body-xs-medium text-primary">
                  {plural(ready, "entry")} ready to import
                  {preview.counts.duplicate > 0 && ` · ${preview.counts.duplicate} already in the Time Sheet`}
                  {preview.counts.error > 0 && (
                    <span className="text-danger-primary">
                      {" "}
                      · {plural(preview.counts.error, "row")} with a problem (skipped)
                    </span>
                  )}
                </p>
                <div className="vertical-scrollbar scrollbar-sm max-h-[45vh] overflow-auto rounded-md border-[0.5px] border-subtle">
                  <table className="w-full min-w-[760px] table-fixed text-left">
                    <colgroup>
                      <col className="w-12" />
                      <col className="w-28" />
                      <col className="w-[36%]" />
                      <col className="w-[20%]" />
                      <col />
                    </colgroup>
                    <thead className="sticky top-0 bg-layer-1">
                      <tr className="text-caption-md-medium text-tertiary">
                        <th className="px-2 py-2 font-medium">Row</th>
                        <th className="px-2 py-2 font-medium">Status</th>
                        <th className="px-2 py-2 font-medium">Project Task</th>
                        <th className="px-2 py-2 font-medium">Submitted for</th>
                        <th className="px-2 py-2 font-medium">When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <Fragment key={row.row}>
                          <tr className="border-t-[0.5px] border-subtle align-top text-primary">
                            <td className="px-2 py-2 text-tertiary tabular-nums">{row.row}</td>
                            <td className="px-2 py-2">
                              <span
                                className={cn(
                                  "rounded-sm px-1.5 py-0.5 text-caption-sm-medium whitespace-nowrap",
                                  STATUS[row.status].className
                                )}
                              >
                                {STATUS[row.status].label}
                              </span>
                            </td>
                            <td className="truncate px-2 py-2" title={row.task}>
                              {row.task ?? "—"}
                            </td>
                            <td className="truncate px-2 py-2" title={row.person}>
                              {row.person ?? "—"}
                            </td>
                            <td className="px-2 py-2 text-secondary">
                              {row.date ? renderFormattedDate(row.date, "dd-MM-yyyy") : "—"}
                              {row.start && row.end && (
                                <>
                                  {", "}
                                  {renderFormattedTime(row.start, "12-hour")} –{" "}
                                  {renderFormattedTime(row.end, "12-hour")}
                                  {row.duration && ` · ${row.duration}`}
                                </>
                              )}
                            </td>
                          </tr>
                          {/* what went wrong and why, and what to do, across the whole width */}
                          {row.message && (
                            <tr>
                              <td />
                              <td colSpan={4} className="px-2 pb-2.5">
                                <p className={row.status === "error" ? "text-danger-primary" : "text-tertiary"}>
                                  {row.message}
                                </p>
                                {row.hint && (
                                  <p className="mt-0.5 text-secondary">
                                    <span className="font-medium text-primary">How to fix: </span>
                                    {row.hint}
                                  </p>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </DialogMain>
        <DialogActions>
          <Button stretch="auto" variant="secondary" size="md" label="Cancel" disabled={!!busy} onClick={onClose} />
          <Button
            stretch="auto"
            variant="primary"
            size="md"
            label={ready ? `Import ${plural(ready, "entry")}` : "Import"}
            disabled={!ready || !!busy}
            loading={busy === "importing"}
            onClick={() => void save()}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
