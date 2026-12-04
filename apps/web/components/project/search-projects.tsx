/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef } from "react";
import { observer } from "mobx-react";
import { CloseOutline, SearchOutline } from "@makeplane/propel/icons";
// hooks
import { useProjectFilter } from "@/hooks/store/use-project-filter";

/**
 * Projects › search: always shown as a field with its icon and what it searches, so it's found at a glance (it was an
 * icon that opened a field, which people missed; user's request, 4 Dec 2026). "/" puts the cursor in it; Escape
 * clears it.
 */
export const ProjectSearch = observer(function ProjectSearch() {
  const { searchQuery, updateSearchQuery } = useProjectFilter();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      // not while typing somewhere else
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <label
      htmlFor="project-search"
      className="flex h-8 w-44 cursor-text items-center gap-2 rounded-md border border-strong bg-surface-1 px-2.5 text-placeholder shadow-raised-100 transition-colors focus-within:border-accent-strong focus-within:text-accent-primary hover:border-accent-strong md:w-72 lg:w-80"
    >
      <SearchOutline className="size-4 shrink-0" />
      <input
        ref={inputRef}
        id="project-search"
        type="search"
        aria-label="Search projects by name or code"
        className="min-w-0 flex-1 border-none bg-transparent text-13 text-primary placeholder:text-placeholder focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        placeholder="Search projects by name or code"
        value={searchQuery}
        onChange={(e) => updateSearchQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") updateSearchQuery("");
        }}
      />
      {searchQuery ? (
        <button
          type="button"
          aria-label="Clear search"
          className="grid size-5 shrink-0 place-items-center rounded-sm text-tertiary hover:bg-layer-transparent-hover hover:text-primary"
          onClick={() => {
            updateSearchQuery("");
            inputRef.current?.focus();
          }}
        >
          <CloseOutline className="size-3" />
        </button>
      ) : (
        <kbd className="hidden shrink-0 rounded-sm border border-subtle px-1.5 text-11 text-tertiary md:inline">/</kbd>
      )}
    </label>
  );
});
