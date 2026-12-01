/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useMemo, useState } from "react";
import { debounce } from "lodash-es";
import { observer } from "mobx-react";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { ArrowCollapseOutline, PinFilled, PinOutline } from "@makeplane/propel/icons";
// plane types
import type { TSticky } from "@plane/types";
// plane utils
import { cn } from "@plane/utils";
// components
import { CreateUpdateIssueModal } from "@/components/issues/issue-modal/modal";
// hooks
import { useSticky } from "@/hooks/use-stickies";
// local imports
import { getStickyColor } from "../../editor/sticky-editor/color-palette";
import { StickyDeleteModal } from "../delete-modal";
import { getStickyChecklistProgress, getStickyTitle, getStickyUpdatedLabel, isJustCreated } from "./helpers";
import { StickyInput } from "./inputs";
import { getRandomStickyColor, useStickyOperations } from "./use-operations";

type TProps = {
  onClose?: () => void;
  workspaceSlug: string;
  className?: string;
  stickyId: string | undefined;
  showToolbar?: boolean;
  handleLayout?: () => void;
};
export const StickyNote = observer(function StickyNote(props: TProps) {
  const { onClose, workspaceSlug, className = "", stickyId, showToolbar, handleLayout } = props;
  // states
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false);
  // store hooks
  const { stickies } = useSticky();
  // sticky operations
  const { stickyOperations } = useStickyOperations({ workspaceSlug });
  // a new sticky's colour, picked once
  const [newStickyColor] = useState(getRandomStickyColor);
  // derived values
  const stickyData: Partial<TSticky> = stickyId ? stickies[stickyId] : { background_color: newStickyColor };
  const backgroundColor = getStickyColor(stickyData?.background_color).backgroundColor;
  const isPinned = !!stickyData?.is_pinned;
  const checklist = getStickyChecklistProgress(stickyData?.description_html);
  const checklistPercent = checklist.total ? Math.round((checklist.done / checklist.total) * 100) : 0;
  const updatedLabel = getStickyUpdatedLabel(stickyData?.updated_at);
  // a sticky made a moment ago pops in (decided once, when it first shows)
  const [popIn] = useState(() => isJustCreated(stickyData?.created_at));

  const handleChange = useCallback(
    async (payload: Partial<TSticky>) => {
      if (stickyId) {
        await stickyOperations.update(stickyId, payload);
      } else {
        await stickyOperations.create({
          background_color: newStickyColor,
          ...payload,
        });
      }
    },
    [stickyId, stickyOperations, newStickyColor]
  );

  const debouncedFormSave = useMemo(
    () =>
      debounce(async (payload: Partial<TSticky>) => {
        await handleChange(payload);
      }, 500),
    [handleChange]
  );

  const handleDelete = async () => {
    if (!stickyId) return;
    onClose?.();
    stickyOperations.remove(stickyId);
  };

  const handleTogglePin = async () => {
    if (!stickyId) return;
    await stickyOperations.update(stickyId, { is_pinned: !isPinned });
    handleLayout?.();
  };

  return (
    <>
      <StickyDeleteModal
        isOpen={isDeleteModalOpen}
        handleSubmit={handleDelete}
        handleClose={() => setIsDeleteModalOpen(false)}
      />
      {/* convert to task: the new task form, filled in with the sticky's text */}
      {isConvertModalOpen && (
        <CreateUpdateIssueModal
          isOpen={isConvertModalOpen}
          onClose={() => setIsConvertModalOpen(false)}
          data={{
            name: getStickyTitle(stickyData?.description_html),
            description_html: stickyData?.description_html,
          }}
        />
      )}
      <div
        className={cn(
          "variance-sticky group/sticky flex h-fit w-full flex-col overflow-y-scroll rounded-md shadow-raised-100 transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-raised-200",
          { "sticky-pop-in": popIn, "ring-1 ring-accent-strong": isPinned },
          className
        )}
        style={{
          backgroundColor,
        }}
      >
        {/* {isStickiesPage && <StickyItemDragHandle isDragging={false} />}{" "} */}
        {/* top row: when it last changed, pin, and (in the stickies window) collapse */}
        {(stickyId || onClose) && (
          <div className="flex h-9 flex-shrink-0 items-center justify-between gap-2 pr-2 pl-4">
            <span className="truncate text-11 text-primary/60">{updatedLabel}</span>
            <div className="flex flex-shrink-0 items-center gap-0.5">
              {stickyId && (
                <Tooltip label={isPinned ? "Unpin" : "Pin to top"}>
                  <button
                    type="button"
                    onClick={handleTogglePin}
                    aria-pressed={isPinned}
                    aria-label={isPinned ? "Unpin" : "Pin to top"}
                    className={cn(
                      "grid size-6 place-items-center rounded-sm transition-[opacity,color,background-color] hover:bg-current/10 focus:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent-strong",
                      isPinned
                        ? "text-accent-primary"
                        : "text-primary/70 opacity-0 group-hover/sticky:opacity-100 hover:text-primary"
                    )}
                  >
                    {isPinned ? <PinFilled className="size-3.5" /> : <PinOutline className="size-3.5" />}
                  </button>
                </Tooltip>
              )}
              {onClose && (
                <button
                  type="button"
                  className="grid size-6 place-items-center rounded-sm text-primary/70 hover:bg-current/10 hover:text-primary"
                  onClick={onClose}
                  aria-label="Collapse"
                >
                  <ArrowCollapseOutline className="size-4" />
                </button>
              )}
            </div>
          </div>
        )}
        {/* checklist progress */}
        {checklist.total > 0 && (
          <div className="px-4 pb-1" aria-label={`${checklist.done} of ${checklist.total} checklist items done`}>
            <div className="flex items-center justify-between text-11 font-medium text-primary/70">
              <span>
                {checklist.done === checklist.total ? "All done 🎉" : `${checklist.done} of ${checklist.total} done`}
              </span>
              <span>{checklistPercent}%</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-current/10 text-primary">
              <div
                className={cn("h-full rounded-full transition-[width] duration-500 ease-out", {
                  "bg-accent-primary": checklist.done < checklist.total,
                  "bg-success-primary": checklist.done === checklist.total,
                })}
                style={{ width: `${checklistPercent}%` }}
              />
            </div>
          </div>
        )}
        {/* inputs */}
        <div>
          <StickyInput
            stickyData={stickyData}
            workspaceSlug={workspaceSlug}
            handleUpdate={(payload) => {
              handleLayout?.();
              debouncedFormSave(payload);
            }}
            stickyId={stickyId}
            handleDelete={() => setIsDeleteModalOpen(true)}
            handleChange={handleChange}
            showToolbar={showToolbar}
            handleTogglePin={stickyId ? handleTogglePin : undefined}
            handleConvertToTask={stickyId ? () => setIsConvertModalOpen(true) : undefined}
          />
        </div>
      </div>
    </>
  );
});
