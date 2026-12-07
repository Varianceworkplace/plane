/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Field, FieldLabel } from "@makeplane/propel/components/field";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { TextArea, TextAreaGroup } from "@makeplane/propel/components/text-area";
import { CheckDoneFilled, ChevronDownOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { cn } from "@plane/utils";
// hooks
import { useAppRouter } from "@/hooks/use-app-router";
// services
import { TicketService } from "@/services/ticket.service";
// local
import { REQUIRED_APPROVAL_STATUS, TICKET_DECISION_STATUSES, TICKET_SECTIONS } from "../constants";
import type { TTicketFieldDef } from "../constants";
import {
  TicketChoiceSelect,
  TicketMemberBadge,
  TicketMemberSelect,
  TicketPrioritySelect,
  TicketStatusSelect,
} from "../properties";
import { TicketRichTextField } from "../rich-text-field";
import type { TTicket, TTicketMeta, TTicketPayload } from "../types";
import { mutate } from "swr";

const ticketService = new TicketService();

/** One line under each section heading, so people know what belongs where. */
const SECTION_DESCRIPTIONS: Record<string, string> = {
  "Ticket Information": "What the ticket is about, who handles it and how urgent it is.",
  "Asset Requirement": "For software, hardware or tool requests: why it's needed and what it's worth.",
  "Description Details": "Anything else the assignee should know.",
  "Ticket Resolution": "How the ticket was resolved. Usually filled in by the assignee.",
};

const sectionId = (index: number) => `ticket-form-section-${index}`;
const sectionBodyId = (index: number) => `ticket-form-section-${index}-fields`;

/** The section each field is in, to open the sections holding fields the Save check flagged. */
const SECTION_OF_FIELD: Record<string, number> = Object.fromEntries(
  TICKET_SECTIONS.flatMap((section, index) =>
    section.rows.flat().flatMap((field) => (field ? [[field.key, index] as const] : []))
  )
);
const ALL_SECTIONS = TICKET_SECTIONS.map((_, index) => index);

const DROPDOWN_KINDS = new Set(["status", "priority", "choice", "member"]);

/** Brings the first field the Save check flagged into view. */
const scrollToFirstError = () =>
  window.requestAnimationFrame(() =>
    document.querySelector("[data-ticket-error]")?.scrollIntoView({ behavior: "smooth", block: "center" })
  );

type TValues = Record<string, string>;
type TErrors = Record<string, string>;

type Props = {
  workspaceSlug: string;
  meta: TTicketMeta;
  ticket?: TTicket; // edit mode
  duplicateFrom?: TTicket; // "Duplicate" action
};

const toValues = (ticket: TTicket | undefined, meta: TTicketMeta): TValues => {
  const values: TValues = {
    name: ticket?.name ?? "",
    assignee_id: ticket?.assignee?.id ?? meta.current_user.id,
    manager_id: ticket?.manager?.id ?? "",
    state_id: ticket?.state?.id ?? "",
    priority: ticket && ticket.priority !== "none" ? ticket.priority : "",
    description_html: ticket?.description_html ?? "",
    solution_html: ticket?.solution_html ?? "",
  };
  TICKET_SECTIONS.forEach((section) =>
    section.rows.flat().forEach((field) => {
      if (field && !(field.key in values)) {
        const raw = ticket ? (ticket as Record<string, unknown>)[field.key] : "";
        values[field.key] = typeof raw === "string" ? raw : "";
      }
    })
  );
  return values;
};

export const TicketForm = observer(function TicketForm(props: Props) {
  const { workspaceSlug, meta, ticket, duplicateFrom } = props;
  const router = useAppRouter();
  const isEdit = !!ticket;
  const initial = useMemo(() => {
    const start = toValues(ticket ?? duplicateFrom, meta);
    // a copy is a new ticket that waits for its Manager again, so it doesn't start Approved / Rejected
    if (!ticket && TICKET_DECISION_STATUSES.includes(duplicateFrom?.state?.name ?? "")) start.state_id = "";
    return start;
  }, [ticket, duplicateFrom, meta]);
  const [values, setValues] = useState<TValues>(initial);
  // a new ticket in Required Approval waits for its Manager (who is required then); any other status needs no approval
  const statusName = (id: string) => meta.statuses.find((state) => state.id === id)?.name;
  const asksApproval = !isEdit && statusName(values.state_id ?? "") === REQUIRED_APPROVAL_STATUS;
  // Waiting for the Manager (an edited ticket that's pending, a new one in Required Approval whose Manager is someone
  // else): Approved / Reject are theirs to decide and the Manager stays as picked.
  const waiting = isEdit
    ? ticket?.approval?.status === "pending"
    : asksApproval && values.manager_id !== meta.current_user.id;
  const isRequired = (field: TTicketFieldDef) =>
    field.key === "manager_id" ? asksApproval || (isEdit && waiting) : !!field.required;
  // statuses not offered: the Manager's decision (unless they file it themselves), and Required Approval once a
  // ticket exists (it's picked when creating it)
  const hiddenStatuses = [
    ...(waiting || (!isEdit && values.manager_id !== meta.current_user.id) ? TICKET_DECISION_STATUSES : []),
    ...(isEdit && ticket?.state?.name !== REQUIRED_APPROVAL_STATUS ? [REQUIRED_APPROVAL_STATUS] : []),
  ];
  const [errors, setErrors] = useState<TErrors>({});
  const [saving, setSaving] = useState(false);
  // collapsible sections: a new ticket (or a copy) starts with every section closed, an edited one with all open
  const [openSections, setOpenSections] = useState<Set<number>>(() => new Set(isEdit ? ALL_SECTIONS : []));
  // after a failed Save: the sections with flagged fields are opened, then the first flagged field is scrolled to
  const [errorScroll, setErrorScroll] = useState(0);
  useEffect(() => {
    if (errorScroll) scrollToFirstError();
  }, [errorScroll]);

  const toggleSection = (index: number) =>
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  const allOpen = openSections.size === TICKET_SECTIONS.length;
  const showErrors = (flagged: TErrors) => {
    const withErrors = Object.keys(flagged)
      .filter((key) => flagged[key])
      .map((key) => SECTION_OF_FIELD[key])
      .filter((index) => index !== undefined);
    if (withErrors.length) setOpenSections((prev) => new Set([...prev, ...withErrors]));
    setErrorScroll((tick) => tick + 1);
  };

  const setValue = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: "" }));
  };

  /** The fields Save would refuse (empty required ones), shown under each. */
  const validate = (): TErrors => {
    const next: TErrors = {};
    TICKET_SECTIONS.forEach((section) =>
      section.rows.flat().forEach((field) => {
        if (field && isRequired(field) && !(values[field.key] ?? "").trim())
          next[field.key] =
            field.key === "manager_id"
              ? `Pick the Manager who approves it (${REQUIRED_APPROVAL_STATUS})`
              : `${field.label} is required`;
      })
    );
    setErrors(next);
    return next;
  };

  const buildPayload = (): TTicketPayload => {
    const payload: Record<string, unknown> = {};
    Object.entries(values).forEach(([key, value]) => {
      if (isEdit && initial[key] === value) return;
      if (["category", "tool_category", "trial_tested", "priority", "manager_id"].includes(key))
        payload[key] = value || null;
      else payload[key] = value;
    });
    return payload as TTicketPayload;
  };

  // per section: how many required fields are filled in, for the section list
  const sectionProgress = TICKET_SECTIONS.map((section) => {
    const required = section.rows.flat().filter((field) => field && isRequired(field));
    const done = required.filter((field) => field && (values[field.key] ?? "").trim()).length;
    return { required: required.length, done };
  });

  const handleSubmit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    const missing = validate();
    if (Object.keys(missing).length) {
      showErrors(missing);
      return;
    }
    setSaving(true);
    try {
      if (isEdit && ticket) {
        const payload = buildPayload();
        const updated = Object.keys(payload).length
          ? await ticketService.update(workspaceSlug, ticket.id, payload)
          : ticket;
        // the ticket's page opens with what was just saved, not a copy kept from before (user's request, 7 Dec 2026)
        if (updated !== ticket) void mutate(["TICKET", workspaceSlug, ticket.id], updated, { revalidate: false });
        setToast({ type: "success", title: "Ticket saved", message: `${ticket.ticket_number} was updated.` });
        if ("visible" in updated && updated.visible === false) router.push(`/${workspaceSlug}/tickets`);
        else router.push(`/${workspaceSlug}/tickets/${ticket.id}`);
      } else {
        const created = await ticketService.create(workspaceSlug, buildPayload());
        setToast({ type: "success", title: "Ticket created", message: `${created.ticket_number} was created.` });
        router.push(`/${workspaceSlug}/tickets/${created.id}`);
      }
    } catch (error) {
      const data = (error ?? {}) as Record<string, string[] | string>;
      const fieldErrors: TErrors = {};
      Object.entries(data).forEach(([key, value]) => {
        fieldErrors[key] = Array.isArray(value) ? value.join(" ") : String(value);
      });
      setErrors(fieldErrors);
      showErrors(fieldErrors);
      setToast({
        type: "error",
        title: "Ticket not saved",
        message: (typeof data.error === "string" && data.error) || "Please correct the highlighted fields.",
      });
    } finally {
      setSaving(false);
    }
  };

  const cancelHref = isEdit ? `/${workspaceSlug}/tickets/${ticket?.id}` : `/${workspaceSlug}/tickets`;

  const actions = (
    <div className="flex items-center gap-2">
      <Link href={cancelHref}>
        <Button stretch="auto" variant="secondary" size="md" label="Cancel" />
      </Link>
      <Button
        stretch="auto"
        variant="primary"
        size="md"
        label={isEdit ? "Save changes" : "Save"}
        loading={saving}
        onClick={() => handleSubmit()}
      />
    </div>
  );

  const renderControl = (field: TTicketFieldDef) => {
    const value = values[field.key] ?? "";
    const invalid = !!errors[field.key];
    switch (field.kind) {
      case "text":
        return (
          <InputGroup size="lg">
            <Input
              size="lg"
              id={`ticket-${field.key}`}
              value={value}
              maxLength={field.maxLength}
              placeholder={field.key === "name" ? "Ticket title" : undefined}
              onChange={(e) => setValue(field.key, e.target.value)}
            />
          </InputGroup>
        );
      case "textarea":
        return (
          <TextAreaGroup resize="vertical">
            <TextArea
              size="lg"
              surface="field"
              autoResize
              maxRows={10}
              id={`ticket-${field.key}`}
              value={value}
              onChange={(e) => setValue(field.key, e.target.value)}
            />
          </TextAreaGroup>
        );
      case "status":
        return (
          <TicketStatusSelect
            meta={meta}
            value={value}
            onChange={(v) => setValue(field.key, v)}
            variant="select-lg"
            invalid={invalid}
            placeholder="Select an Option"
            className="w-full"
            hide={hiddenStatuses.length ? hiddenStatuses : undefined}
          />
        );
      case "priority":
        return (
          <TicketPrioritySelect
            meta={meta}
            value={value}
            onChange={(v) => setValue(field.key, v)}
            variant="select-lg"
            placeholder="Select an Option"
            className="w-full"
          />
        );
      case "choice":
        return (
          <TicketChoiceSelect
            options={(field.options ? meta[field.options] : []).map((o) => ({ value: o, label: o }))}
            value={value}
            onChange={(v) => setValue(field.key, v)}
            placeholder="Select an Option"
            variant="select-lg"
            className="w-full"
          />
        );
      case "member":
        if (isEdit && waiting && field.key === "manager_id")
          return (
            <div
              className="flex h-8 items-center rounded-md border-[0.5px] border-subtle bg-layer-1 px-2.5"
              title="The Manager can't be changed while the ticket waits for their approval."
            >
              <TicketMemberBadge user={ticket?.manager ?? null} />
            </div>
          );
        return (
          <TicketMemberSelect
            meta={meta}
            value={value}
            onChange={(id) => setValue(field.key, id)}
            placeholder="Type to search"
            variant="select-lg"
            invalid={invalid}
            className="w-full"
          />
        );
      case "readonly-creator":
        return (
          <div className="flex h-8 items-center rounded-md border-[0.5px] border-subtle bg-layer-1 px-2.5">
            <TicketMemberBadge user={ticket?.created_by ?? meta.current_user} />
          </div>
        );
      case "richtext":
        return (
          <TicketRichTextField
            id={`ticket-${field.key}-${ticket?.id ?? "new"}`}
            workspaceSlug={workspaceSlug}
            value={value}
            editable
            onChange={(html) => setValue(field.key, html)}
          />
        );
      default:
        return null;
    }
  };

  const renderField = (field: TTicketFieldDef) => (
    <Field key={field.key} name={field.key} invalid={!!errors[field.key]}>
      <div className="flex flex-col gap-1.5">
        <FieldLabel size="md" inset={false} required={isRequired(field)}>
          {field.label}
        </FieldLabel>
        {DROPDOWN_KINDS.has(field.kind) ? (
          <div
            className={cn(
              "rounded-md border-[0.5px] bg-surface-1 transition-colors hover:border-strong",
              errors[field.key] ? "border-danger-strong" : "border-subtle"
            )}
          >
            {renderControl(field)}
          </div>
        ) : (
          renderControl(field)
        )}
        {errors[field.key] && (
          <span data-ticket-error className="text-caption-md-regular text-danger-primary">
            {errors[field.key]}
          </span>
        )}
      </div>
    </Field>
  );

  return (
    <form onSubmit={handleSubmit} className="flex min-h-full flex-col">
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-page-x py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-h5-semibold text-primary">
              {isEdit ? `Edit ticket ${ticket?.ticket_number}` : duplicateFrom ? "Duplicate ticket" : "Create ticket"}
            </h3>
            <p className="text-body-xs-regular text-tertiary">
              {isEdit ? ticket?.name : "Fields marked with * are required."}
            </p>
          </div>
          {actions}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
          {/* section list: jump to a section, see which still have required fields to fill */}
          <nav aria-label="Form sections" className="hidden lg:block">
            <ol className="sticky top-4 flex flex-col gap-0.5">
              {TICKET_SECTIONS.map((section, index) => {
                const progress = sectionProgress[index];
                const complete = progress.required > 0 && progress.done === progress.required;
                return (
                  <li key={section.title}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body-xs-medium text-secondary transition-colors hover:bg-layer-transparent-hover hover:text-primary"
                      onClick={() => {
                        setOpenSections((prev) => new Set([...prev, index]));
                        window.requestAnimationFrame(() =>
                          document
                            .getElementById(sectionId(index))
                            ?.scrollIntoView({ behavior: "smooth", block: "start" })
                        );
                      }}
                    >
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-layer-1 text-caption-sm-medium text-tertiary">
                        {complete ? <CheckDoneFilled className="size-4 text-success-primary" /> : index + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{section.title}</span>
                      {progress.required > 0 && !complete && (
                        <span className="text-caption-sm-regular text-tertiary tabular-nums">
                          {progress.done}/{progress.required}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="-mb-1 flex justify-end">
              <button
                type="button"
                className="rounded-sm px-1.5 py-0.5 text-caption-md-medium text-tertiary hover:bg-layer-transparent-hover hover:text-primary"
                onClick={() => setOpenSections(new Set(allOpen ? [] : ALL_SECTIONS))}
              >
                {allOpen ? "Collapse all" : "Expand all"}
              </button>
            </div>
            {TICKET_SECTIONS.map((section, sectionIndex) => {
              const isOpen = openSections.has(sectionIndex);
              const progress = sectionProgress[sectionIndex];
              const complete = progress.required > 0 && progress.done === progress.required;
              return (
                <section
                  key={section.title}
                  id={sectionId(sectionIndex)}
                  className="scroll-mt-4 rounded-lg border-[0.5px] border-subtle bg-surface-1"
                >
                  {/* the heading opens and closes the section; it says how many required fields are filled in */}
                  <h4>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={sectionBodyId(sectionIndex)}
                      onClick={() => toggleSection(sectionIndex)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg px-5 py-3 text-left transition-colors hover:bg-layer-transparent-hover",
                        isOpen && "rounded-b-none border-b-[0.5px] border-subtle"
                      )}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-body-sm-medium text-primary">{section.title}</span>
                        {SECTION_DESCRIPTIONS[section.title] && (
                          <span className="mt-0.5 text-caption-md-regular text-tertiary">
                            {SECTION_DESCRIPTIONS[section.title]}
                          </span>
                        )}
                      </span>
                      {progress.required > 0 &&
                        (complete ? (
                          <CheckDoneFilled
                            className="size-4 shrink-0 text-success-primary"
                            aria-label="Required fields filled in"
                          />
                        ) : (
                          <span className="shrink-0 rounded-sm bg-layer-1 px-1.5 py-0.5 text-caption-sm-medium text-secondary tabular-nums">
                            {progress.done}/{progress.required} required
                          </span>
                        ))}
                      <ChevronDownOutline
                        className={cn("size-4 shrink-0 text-tertiary transition-transform", isOpen && "rotate-180")}
                      />
                    </button>
                  </h4>
                  {/* closed sections stay mounted (hidden): what was typed, and the editors, are kept */}
                  <div id={sectionBodyId(sectionIndex)} hidden={!isOpen}>
                    <div
                      className={cn(
                        "grid grid-cols-1 gap-x-6 gap-y-4 px-5 py-5",
                        !section.fullWidth && "md:grid-cols-2"
                      )}
                    >
                      {section.rows.flat().map((field, index) =>
                        field ? (
                          renderField(field)
                        ) : (
                          // oxlint-disable-next-line react/no-array-index-key
                          <div key={`empty-${index}`} />
                        )
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 mt-auto border-t-[0.5px] border-subtle bg-surface-1">
        <div className="mx-auto flex w-full max-w-[1100px] justify-end px-page-x py-3">{actions}</div>
      </div>
      <button type="submit" className="hidden" tabIndex={-1} />
    </form>
  );
});
