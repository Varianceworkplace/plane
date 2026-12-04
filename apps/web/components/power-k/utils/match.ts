/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * The search boxes' filter (the top bar's and Cmd/Ctrl+K's): a row shows when every word typed is in it, in any
 * order, so "greenleaf crm" finds "Greenleaf Clinic – CRM Integration" (user's request, 4 Dec 2026). 1 shows the
 * row, 0 hides it, as cmdk expects.
 */
export function powerKFilter(value: string, search: string): number {
  if (value === "no-results") return 1;
  const text = value.toLowerCase();
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return words.every((word) => text.includes(word)) ? 1 : 0;
}
