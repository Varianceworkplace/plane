/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

/**
 * A work item's description, one line long until it's wanted (user's request, 4 Dec 2026): a long description shows its
 * first line cut short with "…", and "Show full description" (or clicking into it to edit) shows all of it; "Show less"
 * folds it again. A description that fits on one line shows as it is. The folding is .variance-desc-collapsed in
 * globals.css (the editor's first block on one line, the others hidden).
 */
export function CollapsibleDescription({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [isLong, setIsLong] = useState(false);

  // long: more than one block, or a first block longer than one line (checked again whenever the content changes)
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const blocks = element.querySelectorAll(".ProseMirror > *");
      const first = blocks[0] as HTMLElement | undefined;
      const nonEmpty = Array.from(blocks).filter(
        (block) => (block.textContent ?? "").trim() || block.querySelector("img")
      );
      let firstIsLong = false;
      if (first) {
        if (element.classList.contains("variance-desc-collapsed")) {
          // folded: the first block is on one line, so it's long when its text runs past the edge
          firstIsLong = first.scrollWidth > first.clientWidth + 1;
        } else {
          // unfolded: long when it wraps onto more than one line
          const lineHeight = parseFloat(getComputedStyle(first).lineHeight) || 24;
          firstIsLong = first.getBoundingClientRect().height > lineHeight * 1.6;
        }
      }
      setIsLong(nonEmpty.length > 1 || firstIsLong);
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(element, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const collapsed = isLong && !expanded;
  return (
    <div className="flex flex-col gap-1">
      <div
        ref={ref}
        className={collapsed ? "variance-desc-collapsed" : undefined}
        // editing shows the whole description
        onFocusCapture={() => setExpanded(true)}
      >
        {children}
      </div>
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="self-start text-caption-md-medium text-accent-primary hover:underline"
        >
          {expanded ? "Show less" : "Show full description"}
        </button>
      )}
    </div>
  );
}
