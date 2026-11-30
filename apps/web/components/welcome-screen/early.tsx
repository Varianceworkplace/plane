/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { isWelcomeScreenDesign } from "@plane/constants";
import { WELCOME_SCREEN_FADE_IN_MS, WelcomeScreen } from "@plane/blocks/welcome-screen";
import type { TWelcomeScreenDesign } from "@plane/types";
// app
import { endWelcomePrepaint, readWelcomePrepaint } from "@/app/welcome-prepaint";
// assets
import VarianceMarkImage from "@/app/assets/logos/variance-mark.png?url";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUser } from "@/hooks/store/user";
import { useAppRouter } from "@/hooks/use-app-router";
// local imports
import { takeWelcomeScreenTurn } from "./turn";

type TEarlyWelcome = { design: TWelcomeScreenDesign; slug: string };

/**
 * The welcome screen straight after sign-in. The page has been showing the welcome's moving night sky since its first
 * frame (app/welcome-prepaint.ts); as soon as the app's core is up, this fades the welcome in over it, without
 * waiting for the workspace's data, and records the day. When it fades away, Home (the dashboard) is ready underneath.
 */
export const EarlyWelcomeScreen = observer(function EarlyWelcomeScreen() {
  const { markWelcomeScreenSeen } = useWorkspace();
  const { data: currentUser } = useUser();
  const router = useAppRouter();
  const [playing, setPlaying] = useState<TEarlyWelcome | null>(null);
  // decided once (effects run twice in development; the ref keeps the first answer)
  const decided = useRef(false);

  useLayoutEffect(() => {
    if (decided.current) return;
    decided.current = true;
    const hint = readWelcomePrepaint();
    if (!hint || !isWelcomeScreenDesign(hint.design)) return;
    if (!takeWelcomeScreenTurn("early")) return;
    setPlaying({ design: hint.design, slug: hint.slug });
    // the sky goes once the welcome has faded in over it
    endWelcomePrepaint(WELCOME_SCREEN_FADE_IN_MS);
    void markWelcomeScreenSeen(hint.slug);
  }, [markWelcomeScreenSeen]);

  if (!playing) return null;
  return (
    <WelcomeScreen
      design={playing.design}
      name={currentUser?.first_name || currentUser?.display_name}
      logoSrc={VarianceMarkImage}
      fadeIn
      // as it fades away by itself, Home (the dashboard) opens underneath
      onLeave={() => router.push(`/${playing.slug}/`)}
      onClose={() => setPlaying(null)}
    />
  );
});
