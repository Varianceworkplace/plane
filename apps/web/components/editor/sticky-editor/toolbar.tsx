/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useEffect, useState, useCallback } from "react";
import { SmilePlus } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import {
  ConvertToWorkItemOutline,
  DeleteOutline,
  MoreHorizontalOutline,
  PaletteOutline,
  PinOutline,
  UnpinOutline,
} from "@makeplane/propel/icons";
// editor
import type { EditorRefApi } from "@plane/editor";
// ui
import { EmojiPicker, stringToEmoji } from "@plane/blocks/emoji-icon-picker";
import { useOutsideClickDetector } from "@plane/hooks";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { TSticky } from "@plane/types";
// constants
import { cn } from "@plane/utils";
import type { ToolbarMenuItem } from "@plane/editor";
import { TOOLBAR_ITEMS } from "@plane/editor";
// helpers
import { ColorPalette } from "./color-palette";

type Props = {
  executeCommand: (item: ToolbarMenuItem) => void;
  editorRef: EditorRefApi | null;
  handleColorChange: (data: Partial<TSticky>) => Promise<void>;
  handleDelete: () => void;
  /** the sticky's background colour now (ticked in the palette) */
  currentColor?: string | null;
  isPinned?: boolean;
  handleTogglePin?: () => void;
  handleConvertToTask?: () => void;
};

const toolbarItems = TOOLBAR_ITEMS.sticky;

// icons readable on every sticky colour, in both themes: the theme's text colour, a tint of it on hover
const ICON_BUTTON =
  "grid size-6 flex-shrink-0 place-items-center rounded-sm text-primary/75 transition-colors hover:bg-current/10 hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-strong";

export function StickyEditorToolbar(props: Props) {
  const {
    executeCommand,
    editorRef,
    handleColorChange,
    handleDelete,
    currentColor,
    isPinned = false,
    handleTogglePin,
    handleConvertToTask,
  } = props;

  // State to manage active states of toolbar items
  const [activeStates, setActiveStates] = useState<Record<string, boolean>>({});
  const [showColorPalette, setShowColorPalette] = useState(false);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const colorPaletteRef = React.useRef<HTMLDivElement>(null);
  // Function to update active states
  const updateActiveStates = useCallback(() => {
    if (!editorRef) return;
    const newActiveStates: Record<string, boolean> = {};
    Object.values(toolbarItems)
      .flat()
      .forEach((item) => {
        // TODO: update this while toolbar homogenization
        // @ts-expect-error type mismatch here
        newActiveStates[item.renderKey] = editorRef.isMenuItemActive({
          itemKey: item.itemKey,
          ...item.extraProps,
        });
      });
    setActiveStates(newActiveStates);
  }, [editorRef]);

  // useEffect to call updateActiveStates when isActive prop changes
  useEffect(() => {
    if (!editorRef) return;
    const unsubscribe = editorRef.onStateChange(updateActiveStates);
    updateActiveStates();
    return () => unsubscribe();
  }, [editorRef, updateActiveStates]);

  useOutsideClickDetector(colorPaletteRef, () => setShowColorPalette(false));

  return (
    <div className="flex h-full w-full items-center justify-between gap-1">
      <div className="relative my-auto flex items-center gap-0.5" ref={colorPaletteRef}>
        {/* color palette */}
        {showColorPalette && (
          <ColorPalette
            current={currentColor}
            handleUpdate={handleColorChange}
            editorRef={editorRef}
            onPicked={() => setShowColorPalette(false)}
          />
        )}
        <Tooltip label="Colours">
          <button
            type="button"
            onClick={() => setShowColorPalette(!showColorPalette)}
            className={ICON_BUTTON}
            aria-label="Background and text colour"
            aria-expanded={showColorPalette}
          >
            <PaletteOutline className="size-4" />
          </button>
        </Tooltip>

        {/* emoji: goes in where the cursor is (typing ":" and a name works too, e.g. :smile) */}
        <Tooltip label="Emoji (or type :)">
          <span className="flex">
            <EmojiPicker
              isOpen={isEmojiPickerOpen}
              handleToggle={setIsEmojiPickerOpen}
              showIconTab={false}
              placement="top-start"
              buttonClassName={ICON_BUTTON}
              label={
                <>
                  <SmilePlus className="size-4" aria-hidden />
                  <span className="sr-only">Add emoji</span>
                </>
              }
              onChange={(value) => {
                if (value.type !== "emoji") return;
                const emoji = stringToEmoji(value.value);
                if (emoji) editorRef?.setEditorValueAtCursorPosition(emoji);
              }}
            />
          </span>
        </Tooltip>

        {Object.keys(toolbarItems).map((key) =>
          toolbarItems[key].map((item) => {
            const isItemActive = activeStates[item.renderKey];

            return (
              <Tooltip key={item.renderKey} label={item.name} shortcut={item.shortcut?.join(" + ")}>
                <button
                  type="button"
                  onClick={() => executeCommand(item)}
                  className={cn(ICON_BUTTON, { "bg-current/10 text-primary": isItemActive })}
                  aria-label={item.name}
                  aria-pressed={!!isItemActive}
                >
                  <item.icon className="h-3.5 w-3.5" strokeWidth={2.5} />
                </button>
              </Tooltip>
            );
          })
        )}
      </div>

      {/* more: pin, convert to task, delete */}
      <Menu>
        <MenuTrigger
          render={
            <button type="button" className={ICON_BUTTON} aria-label="More actions">
              <MoreHorizontalOutline className="size-4" />
            </button>
          }
        />
        <MenuContent side="top" align="end">
          {handleTogglePin && (
            <MenuItem
              label={isPinned ? "Unpin" : "Pin to top"}
              icon={isPinned ? <UnpinOutline className="size-3.5" /> : <PinOutline className="size-3.5" />}
              onClick={handleTogglePin}
            />
          )}
          {handleConvertToTask && (
            <MenuItem
              label="Convert to task"
              icon={<ConvertToWorkItemOutline className="size-3.5" />}
              onClick={handleConvertToTask}
            />
          )}
          <MenuItem
            label="Delete"
            variant="danger"
            icon={<DeleteOutline className="size-3.5" />}
            onClick={handleDelete}
          />
        </MenuContent>
      </Menu>
    </div>
  );
}
