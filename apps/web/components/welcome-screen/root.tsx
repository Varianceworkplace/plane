/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { isWelcomeScreenDesign } from "@plane/constants";
import { WelcomeScreen } from "@plane/blocks/welcome-screen";
import type { IWorkspace, TWelcomeScreenDesign } from "@plane/types";
// assets
import VarianceMarkImage from "@/app/assets/logos/variance-mark.png?url";
// app
import { endWelcomePrepaint } from "@/app/welcome-prepaint";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUser } from "@/hooks/store/user";
import { useAppRouter } from "@/hooks/use-app-router";
// local imports
import { takeWelcomeScreenTurn, welcomeScreenTurnHolder } from "./turn";

/** The design to play now, if the workspace list says it is due for this person. */
const dueDesign = (workspace: IWorkspace | null): TWelcomeScreenDesign | null => {
  const design = workspace?.welcome_screen_design;
  return workspace?.welcome_screen_due && isWelcomeScreenDesign(design) ? design : null;
};

/**
 * Plays the workspace's welcome screen once a day (Settings › Welcome screen): the first time the person opens
 * Variance Workplace that day. The workspace list, loaded before the app shows anything, says whether it is due, so the
 * welcome is decided on the first render and covers the screen from the very first frame, with no glimpse of the
 * dashboard. As it starts, the day is recorded on the server, so signing out and back in, another tab or another device
 * the same day doesn't play it again. It needs no clicks: after a moment it fades away by itself and Home (the
 * dashboard) opens. With no design picked, nothing shows and people land straight in the app.
 */
export const WelcomeScreenRoot = observer(function WelcomeScreenRoot() {
  const { currentWorkspace, markWelcomeScreenSeen } = useWorkspace();
  const { data: currentUser } = useUser();
  const router = useAppRouter();
  // decided once, as this mounts (the workspace is loaded by then); an admin changing the design later doesn't start
  // it over their screen
  const [playing, setPlaying] = useState<TWelcomeScreenDesign | null>(() => dueDesign(currentWorkspace));
  const recorded = useRef(false);
  const decided = useRef(false);
  const workspaceSlug = currentWorkspace?.slug;

  // before the first paint: play only if nobody has on this page (straight after sign-in EarlyWelcomeScreen already
  // has); and if the sky painted before the app loaded is somehow still up without it, hand over to the app now
  useLayoutEffect(() => {
    if (decided.current) return;
    decided.current = true;
    if (playing && !takeWelcomeScreenTurn("workspace")) setPlaying(null);
    if (welcomeScreenTurnHolder() !== "early") endWelcomePrepaint();
  }, [playing]);

  // record the day as soon as it plays (once, even when effects run twice in development)
  useEffect(() => {
    if (!playing || !workspaceSlug || recorded.current || welcomeScreenTurnHolder() !== "workspace") return;
    recorded.current = true;
    void markWelcomeScreenSeen(workspaceSlug);
  }, [playing, workspaceSlug, markWelcomeScreenSeen]);

  if (!playing) return null;
  return (
    <WelcomeScreen
      design={playing}
      name={currentUser?.first_name || currentUser?.display_name}
      logoSrc={VarianceMarkImage}
      // as it fades away by itself, Home (the dashboard) opens underneath
      onLeave={() => {
        if (workspaceSlug) router.push(`/${workspaceSlug}/`);
      }}
      onClose={() => setPlaying(null)}
    />
  );
});
