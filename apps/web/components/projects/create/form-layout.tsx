/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { ChevronDownOutline } from "@makeplane/propel/icons";
import { cn } from "@plane/utils";

// The create project popup's layout, the same look as the project task form (components/task-details/form-section.tsx):
// numbered steps down the left, a card per step, fields on the 6-column grid of globals.css (.variance-task-grid).

type TFormStep = { title: string; hint: string };

export const projectFormStepId = (step: number) => `project-form-step-${step}`;

/** Puts a field over `span` of the grid's 6 columns: 2 for a third of a row, 3 half, 4 two thirds, 6 the row. */
export function Span({ span, children }: { span: 2 | 3 | 4 | 6; children: ReactNode }) {
  const className = { 2: "vt-span-2", 3: "vt-span-3", 4: "vt-span-4", 6: "vt-span-6" }[span];
  return <div className={cn("flex min-w-0 flex-col", className)}>{children}</div>;
}

/**
 * One step of the form: a number, a title and a one-line hint, then its fields on a 6-column grid. A `collapsible`
 * step (optional fields only) folds away; `open` / `onToggle` say whether it's open.
 */
export function FormSection(props: {
  step: number;
  steps: readonly TFormStep[];
  children: ReactNode;
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const { step, steps, children, collapsible = false, open = true, onToggle } = props;
  const { title, hint } = steps[step - 1];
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
    <section
      id={projectFormStepId(step)}
      className="scroll-mt-2 rounded-xl border-[0.5px] border-subtle bg-layer-1 p-5"
    >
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
      {isOpen && <div className="variance-task-grid mt-4">{children}</div>}
    </section>
  );
}

/** The steps down the left: where you are, and a click jumps to a step. Hidden below 1024px, as on the task form. */
export function FormStepRail(props: { steps: readonly TFormStep[]; active: number; onPick: (step: number) => void }) {
  const { steps, active, onPick } = props;
  return (
    <nav aria-label="Form steps" className="sticky top-0 hidden w-52 flex-shrink-0 self-start lg:block">
      <ol className="flex flex-col gap-1">
        {steps.map(({ title, hint }, index) => {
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
