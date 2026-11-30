/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * The welcome screen plays at most once per page load. Two places may start it: straight after sign-in, from the
 * sign-in's hint before the app has loaded its data (EarlyWelcomeScreen), or once the workspace has loaded
 * (WelcomeScreenRoot, for a first visit of the day without signing in). Whichever asks first gets the turn.
 */

export type TWelcomeScreenStarter = "early" | "workspace";

let holder: TWelcomeScreenStarter | null = null;

/** True if `starter` gets to play the welcome now (nobody has yet on this page). */
export const takeWelcomeScreenTurn = (starter: TWelcomeScreenStarter): boolean => {
  if (holder) return false;
  holder = starter;
  return true;
};

/** Who has played (or is playing) the welcome on this page, if anyone. */
export const welcomeScreenTurnHolder = (): TWelcomeScreenStarter | null => holder;
