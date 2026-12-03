/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentProps } from "react";
// plane imports
import {
  DialogContent as PropelDialogContent,
  DialogMain as PropelDialogMain,
} from "@makeplane/propel/components/dialog";

// Every popup in the app comes from here: the propel dialog as it is, except that it scrolls when it's taller than
// the screen (user's request, 3 Dec 2026). Propel caps a dialog at the screen's height but clips what doesn't fit,
// so on a short screen or with browser zoom a popup's lower fields and buttons were cut off.
export * from "@makeplane/propel/components/dialog";

/**
 * The dialog box. Its content scrolls when it doesn't fit. A dialog laid out with `DialogMain` / `DialogBody` /
 * `DialogActions` is unchanged: its body takes the room and scrolls there, the buttons stay in view, and this never
 * scrolls too. One that puts its content straight in the box (a form, a list) scrolls here instead of being cut off.
 */
export function DialogContent(props: ComponentProps<typeof PropelDialogContent>) {
  const { children, ...rest } = props;
  return (
    <PropelDialogContent {...rest}>
      <div className="vertical-scrollbar scrollbar-sm flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        {children}
      </div>
    </PropelDialogContent>
  );
}

/**
 * The dialog's main section: it scrolls when what's put in it (rather than in `DialogBody`) doesn't fit, with the
 * buttons (`DialogActions`) staying in view below it. With a `DialogBody` the body scrolls and this doesn't.
 */
export function DialogMain(props: ComponentProps<typeof PropelDialogMain>) {
  // (classes go in through `render`, the way propel adds them; `!`: over propel's own overflow-clip)
  return (
    <PropelDialogMain
      render={<div className="vertical-scrollbar scrollbar-sm overflow-y-auto! overscroll-contain" />}
      {...props}
    />
  );
}
