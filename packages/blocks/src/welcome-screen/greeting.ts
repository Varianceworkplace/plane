/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TGreetingPeriod = "morning" | "afternoon" | "evening";

/** Same split as Home's greeting: before noon, before 6 pm, then evening. */
export const getGreetingPeriod = (date: Date): TGreetingPeriod => {
  const hour = date.getHours();
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
};
