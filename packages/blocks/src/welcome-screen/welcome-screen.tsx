/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@plane/i18n";
import type { TWelcomeScreenDesign } from "@plane/types";
// local imports
import { createAuroraRenderer } from "./renderers/aurora";
import { createCityMorningRenderer } from "./renderers/city-morning";
import { createGoldenLakeRenderer } from "./renderers/golden-lake";
import type { TPointer, TRenderer, TRendererContext } from "./renderers/utils";
import { SunriseScene } from "./scenes/sunrise-scene";
import { getGreetingPeriod } from "./greeting";
import { WELCOME_SCREEN_CSS, WELCOME_SCREEN_STYLE_ID } from "./styles";

export type TWelcomeScreenProps = {
  design: TWelcomeScreenDesign;
  /** The person's first name, for the greeting. */
  name?: string | null;
  /** The logo mark (a square-ish image), shown in the corner, the greeting and, for some designs, the scene. */
  logoSrc: string;
  brandName?: string;
  /** Fade in over what is already on screen (the sky painted before the app loaded) instead of appearing at once. */
  fadeIn?: boolean;
  /** Called when the welcome starts to fade away (by itself, or on Esc): the moment to open Home underneath it. */
  onLeave?: () => void;
  /** Called once the welcome has faded away. */
  onClose: () => void;
};

/** How long the exit takes before `onClose`. */
export const WELCOME_SCREEN_EXIT_MS = 1050;
/** How long the fade-in takes (`fadeIn`). */
export const WELCOME_SCREEN_FADE_IN_MS = 450;
/** How long the finished welcome stays on screen before it leaves by itself. */
export const WELCOME_SCREEN_HOLD_MS = 1500;
/** The word in the headline drawn in the brand colour, on a line of its own. */
const BRAND_WORD = "Variance";
/** When the words start to appear, per design (seconds). */
const REVEAL_AT: Record<TWelcomeScreenDesign, number> = {
  sunrise: 3.1,
  aurora: 3.25,
  "golden-lake": 3.75,
  "city-morning": 3.3,
};
/** The date line, the last thing to appear, has finished this long after the words start (seconds). */
const REVEAL_LASTS = 1.7;

/** When the welcome starts to leave by itself: everything has appeared, plus a moment to read it (ms). */
export const welcomeScreenLeavesAfterMs = (design: TWelcomeScreenDesign): number =>
  Math.round((REVEAL_AT[design] + REVEAL_LASTS) * 1000) + WELCOME_SCREEN_HOLD_MS;

const RENDERERS: Partial<Record<TWelcomeScreenDesign, (context: TRendererContext) => TRenderer>> = {
  aurora: createAuroraRenderer,
  "golden-lake": createGoldenLakeRenderer,
  "city-morning": createCityMorningRenderer,
};

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** App locale codes that aren't the standard language tag. */
const INTL_LOCALES: Record<string, string> = { ua: "uk" };

const formatToday = (date: Date, locale: string): string => {
  const options: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" };
  try {
    return new Intl.DateTimeFormat(INTL_LOCALES[locale] ?? locale, options).format(date);
  } catch {
    return new Intl.DateTimeFormat("en", options).format(date);
  }
};

const nextFrame = (callback: FrameRequestCallback): number =>
  typeof window.requestAnimationFrame === "function"
    ? window.requestAnimationFrame(callback)
    : window.setTimeout(() => callback(performance.now()), 16);

const cancelFrame = (id: number): void => {
  if (typeof window.cancelAnimationFrame === "function") window.cancelAnimationFrame(id);
  else window.clearTimeout(id);
};

function Scene({ design }: { design: TWelcomeScreenDesign }) {
  if (design === "sunrise") return <SunriseScene />;
  if (design === "aurora")
    return (
      <>
        <canvas className="vws-canvas vws-au-blur" aria-hidden="true" />
        <div className="vws-au-floor" aria-hidden="true" />
        <canvas className="vws-canvas vws-au-sharp" aria-hidden="true" />
      </>
    );
  return <canvas className="vws-canvas" aria-hidden="true" />;
}

function AuroraLogo({ logoSrc }: { logoSrc: string }) {
  return (
    <div className="vws-au-logo" aria-hidden="true">
      <div className="vws-au-logo-in">
        <div className="vws-au-ring vws-au-ring-glow" />
        <div className="vws-au-ring" />
        <div className="vws-au-disc">
          <span className="vws-au-wave" />
          <span className="vws-au-wave vws-au-wave-2" />
          <span className="vws-au-bulb" />
          <img className="vws-au-mark" src={logoSrc} alt="" />
        </div>
      </div>
    </div>
  );
}

/**
 * The full-screen animated welcome. It plays its design, keeps the finished welcome on screen for a moment, then fades
 * away by itself: `onLeave` as the fade starts, `onClose` when it has gone. There is nothing to click; Esc leaves early.
 * With "reduce motion" on, it shows the finished frame straight away and leaves at the same time.
 */
export function WelcomeScreen(props: TWelcomeScreenProps) {
  const { design, name, logoSrc, brandName = "Variance Workplace", fadeIn = false, onLeave, onClose } = props;
  const { t, currentLocale } = useTranslation();
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<TPointer>({ x: 0, y: 0, tx: 0, ty: 0, px: -9999, py: -9999 });
  const onCloseRef = useRef(onClose);
  const onLeaveRef = useRef(onLeave);
  const leavingRef = useRef(false);
  const exitTimer = useRef<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const now = useMemo(() => new Date(), []);
  const reduceMotion = useMemo(prefersReducedMotion, []);

  useEffect(() => {
    onCloseRef.current = onClose;
    onLeaveRef.current = onLeave;
  }, [onClose, onLeave]);

  const leave = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    onLeaveRef.current?.();
    exitTimer.current = window.setTimeout(() => onCloseRef.current(), reduceMotion ? 10 : WELCOME_SCREEN_EXIT_MS);
  }, [reduceMotion]);

  // it leaves by itself once everything has appeared and had a moment on screen
  useEffect(() => {
    const timer = window.setTimeout(leave, welcomeScreenLeavesAfterMs(design));
    return () => window.clearTimeout(timer);
  }, [design, leave]);

  useEffect(
    () => () => {
      if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
    },
    []
  );

  // pointer depth; Esc leaves early; focus stays on the welcome while it is there
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.focus({ preventScroll: true });
    const onPointerMove = (event: PointerEvent) => {
      const box = root.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const x = Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width - 0.5) * 2));
      const y = Math.max(-1, Math.min(1, ((event.clientY - box.top) / box.height - 0.5) * 2));
      Object.assign(pointer.current, { tx: x, ty: y, px: event.clientX - box.left, py: event.clientY - box.top });
      root.style.setProperty("--mx", x.toFixed(3));
      root.style.setProperty("--my", y.toFixed(3));
    };
    const onPointerLeave = () => {
      Object.assign(pointer.current, { tx: 0, ty: 0, px: -9999, py: -9999 });
      root.style.setProperty("--mx", "0");
      root.style.setProperty("--my", "0");
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        leave();
      } else if (event.key === "Tab") {
        event.preventDefault();
      }
    };
    root.addEventListener("pointermove", onPointerMove);
    root.addEventListener("pointerleave", onPointerLeave);
    root.addEventListener("keydown", onKeyDown);
    return () => {
      root.removeEventListener("pointermove", onPointerMove);
      root.removeEventListener("pointerleave", onPointerLeave);
      root.removeEventListener("keydown", onKeyDown);
    };
  }, [leave]);

  // Aurora: the logo starts in the middle of the screen, then rises above the words
  useLayoutEffect(() => {
    if (design !== "aurora") return;
    const root = rootRef.current;
    const logo = root?.querySelector<HTMLElement>(".vws-au-logo");
    if (!root || !logo) return;
    const drop = root.clientHeight / 2 - (logo.offsetTop + logo.offsetHeight / 2);
    logo.style.setProperty("--vws-drop", `${Math.round(drop)}px`);
  }, [design]);

  // the canvas designs paint every frame
  useEffect(() => {
    const createRenderer = RENDERERS[design];
    const root = rootRef.current;
    if (!createRenderer || !root) return;
    const logo = typeof Image === "function" ? new Image() : null;
    if (logo) logo.src = logoSrc;
    const renderer = createRenderer({ root, pointer: pointer.current, logo, reduceMotion });
    renderer.resize();
    const onResize = () => renderer.resize();
    window.addEventListener("resize", onResize);
    const startedAt = performance.now();
    let frameId = 0;
    const frame = (time: number) => {
      const p = pointer.current;
      p.x += (p.tx - p.x) * 0.05;
      p.y += (p.ty - p.y) * 0.05;
      renderer.draw(reduceMotion ? 9 : (time - startedAt) / 1000);
      if (!reduceMotion) frameId = nextFrame(frame);
    };
    frameId = nextFrame(frame);
    return () => {
      cancelFrame(frameId);
      window.removeEventListener("resize", onResize);
    };
  }, [design, logoSrc, reduceMotion]);

  const revealAt = REVEAL_AT[design];
  const period = getGreetingPeriod(now);
  const greeting = name
    ? t(`home.welcome_screen.greeting.${period}`, { name })
    : t(`home.welcome_screen.greeting.${period}_plain`);
  // ordinary spaces only: a no-break space (French "Workplace !") keeps its word together
  const words = t("home.welcome_screen.headline")
    .split(/ +/)
    .filter(Boolean)
    .map((text, position) => ({ text, position, id: `${position}:${text}` }));

  const body = (
    <>
      <div className="vws-chip vws-reveal" style={{ animationDelay: `${revealAt}s` }}>
        <span className="vws-chip-logo">
          <img src={logoSrc} alt="" />
        </span>
        <span>{greeting}</span>
      </div>
      <h1 id={titleId} className="vws-h1">
        {words.map((word) => {
          const isBrand = word.text.replace(/[^\p{L}]/gu, "") === BRAND_WORD;
          return (
            <Fragment key={word.id}>
              {word.position > 0 && (isBrand ? <br /> : " ")}
              <span className={isBrand ? "vws-word vws-brandword" : "vws-word"}>
                <span style={{ animationDelay: `${revealAt + 0.22 + word.position * 0.09}s` }}>{word.text}</span>
              </span>
            </Fragment>
          );
        })}
      </h1>
      <p className="vws-sub vws-reveal" style={{ animationDelay: `${revealAt + 0.8}s` }}>
        {t("home.welcome_screen.tagline", { date: formatToday(now, currentLocale) })}
      </p>
    </>
  );

  let content = body;
  if (design === "golden-lake")
    content = (
      <div className="vws-gl-card" style={{ animationDelay: `${revealAt - 0.35}s` }}>
        {body}
      </div>
    );
  if (design === "aurora")
    content = (
      <>
        <AuroraLogo logoSrc={logoSrc} />
        {body}
      </>
    );

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={rootRef}
      className={["vws", fadeIn && "vws-fade-in", leaving && "vws-leaving"].filter(Boolean).join(" ")}
      data-design={design}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <style href={WELCOME_SCREEN_STYLE_ID} precedence="default">
        {WELCOME_SCREEN_CSS}
      </style>
      <Scene design={design} />
      <div className="vws-content">{content}</div>
      <div className="vws-chrome">
        <div className="vws-brand">
          <span className="vws-brand-tile">
            <img src={logoSrc} alt="" />
          </span>
          <span>{brandName}</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
