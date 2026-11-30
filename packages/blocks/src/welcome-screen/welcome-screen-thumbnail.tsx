/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TWelcomeScreenDesign } from "@plane/types";
import { WELCOME_SCREEN_CSS, WELCOME_SCREEN_STYLE_ID } from "./styles";

export type TWelcomeScreenThumbnailProps = {
  design: TWelcomeScreenDesign;
  className?: string;
};

/** A small still of a welcome screen design, for choosing one. */
export function WelcomeScreenThumbnail({ design, className }: TWelcomeScreenThumbnailProps) {
  return (
    <>
      <style href={WELCOME_SCREEN_STYLE_ID} precedence="default">
        {WELCOME_SCREEN_CSS}
      </style>
      <span className={className ? `vws-thumb ${className}` : "vws-thumb"} data-design={design} aria-hidden="true" />
    </>
  );
}
