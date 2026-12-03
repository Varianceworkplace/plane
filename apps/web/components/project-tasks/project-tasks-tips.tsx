/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { CloseOutline } from "@makeplane/propel/icons";
// hooks
import { useUser } from "@/hooks/store/user";

const TIPS_HIDDEN_KEY = "variance_project_tasks_tips_hidden";

const readHidden = (userId: string | undefined) => {
  try {
    return !!userId && window.localStorage.getItem(`${TIPS_HIDDEN_KEY}_${userId}`) === "1";
  } catch {
    return false;
  }
};

/**
 * Projects › Project Tasks: three short tips for people new to the list, until they close it (remembered per person
 * in this browser).
 */
export const ProjectTasksTips = observer(function ProjectTasksTips() {
  const { data: currentUser } = useUser();
  const userId = currentUser?.id;
  const [closedNow, setClosedNow] = useState(false);
  if (closedNow || !userId || readHidden(userId)) return null;

  const close = () => {
    setClosedNow(true);
    try {
      window.localStorage.setItem(`${TIPS_HIDDEN_KEY}_${userId}`, "1");
    } catch {
      // storage blocked: it stays closed until the page reloads
    }
  };

  return (
    <div className="mx-4 mt-3 flex flex-shrink-0 items-start gap-3 rounded-lg border border-accent-subtle bg-accent-subtle px-4 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-body-xs-semibold text-primary">New here? Three things to know</span>
        <ul className="list-disc space-y-0.5 pl-4 text-body-xs-regular text-secondary">
          <li>
            <span className="font-medium text-primary">Click a task</span> to open it and see everything about it.
          </li>
          <li>
            <span className="font-medium text-primary">Start timer</span> on a task while you work; stop it when you
            finish.
          </li>
          <li>
            Use the <span className="font-medium text-primary">tabs</span> and{" "}
            <span className="font-medium text-primary">filters</span> below to find tasks quickly.
          </li>
        </ul>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label="Don't show these tips again"
        title="Don't show again"
        className="ml-auto grid size-6 flex-shrink-0 place-items-center rounded-sm text-tertiary hover:bg-layer-transparent-hover hover:text-primary"
      >
        <CloseOutline className="size-3.5" />
      </button>
    </div>
  );
});
