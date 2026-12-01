/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { calculateTimeAgo } from "@plane/utils";

export type TStickyChecklistProgress = { done: number; total: number };

/** How many checklist items a sticky has, and how many are ticked (the editor's task list items). */
export const getStickyChecklistProgress = (html: string | null | undefined): TStickyChecklistProgress => {
  if (!html || !html.includes("taskItem")) return { done: 0, total: 0 };
  const items = html.match(/<li\b[^>]*data-type="taskItem"[^>]*>/g) ?? [];
  const done = items.filter((tag) => /data-checked="true"/.test(tag)).length;
  return { done, total: items.length };
};

/** The sticky's first line of text: the name of a task made from it. */
export const getStickyTitle = (html: string | null | undefined, maxLength = 255): string => {
  if (!html || typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const block of Array.from(doc.body.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li"))) {
    const text = (block.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) return text.slice(0, maxLength);
  }
  return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength);
};

/** "Updated just now", "Updated 5 minutes ago"… */
export const getStickyUpdatedLabel = (updatedAt: string | null | undefined): string => {
  if (!updatedAt) return "";
  const time = Date.parse(updatedAt);
  if (Number.isNaN(time)) return "";
  if (Date.now() - time < 60_000) return "Updated just now";
  return `Updated ${calculateTimeAgo(updatedAt)}`;
};

/** A sticky made a moment ago (it pops in when it first shows). */
export const isJustCreated = (createdAt: string | null | undefined, withinMs = 8000): boolean => {
  if (!createdAt) return false;
  const time = Date.parse(createdAt);
  return !Number.isNaN(time) && Date.now() - time < withinMs;
};
