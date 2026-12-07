/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef } from "react";

/**
 * "A work item was saved": announced once the server has the change (created, edited, moved, deleted), so what's
 * worked out on the server from many work items (the Project Tasks tab counts) is asked for again then, not at the
 * moment the screen changes, when the server doesn't have the change yet (user's request, 7 Dec 2026: changes show
 * without a refresh).
 */
const WORK_ITEM_SAVED = "variance:work-item-saved";

export const announceWorkItemSaved = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(WORK_ITEM_SAVED));
};

/** Calls `onSaved` after work items are saved; several saves close together make one call. */
export const useOnWorkItemSaved = (onSaved: () => void, delayMs = 250) => {
  const callback = useRef(onSaved);
  callback.current = onSaved;
  useEffect(() => {
    let timer: number | undefined;
    const handle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => callback.current(), delayMs);
    };
    window.addEventListener(WORK_ITEM_SAVED, handle);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(WORK_ITEM_SAVED, handle);
    };
  }, [delayMs]);
};
