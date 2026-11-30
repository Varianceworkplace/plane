/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export {
  WelcomeScreen,
  WELCOME_SCREEN_EXIT_MS,
  WELCOME_SCREEN_FADE_IN_MS,
  WELCOME_SCREEN_HOLD_MS,
  welcomeScreenLeavesAfterMs,
} from "./welcome-screen";
export type { TWelcomeScreenProps } from "./welcome-screen";
export { WelcomeScreenThumbnail } from "./welcome-screen-thumbnail";
export type { TWelcomeScreenThumbnailProps } from "./welcome-screen-thumbnail";
export { getGreetingPeriod } from "./greeting";
export type { TGreetingPeriod } from "./greeting";
