/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TWelcomeScreenDesign } from "@plane/types";

// English copy, as in packages/i18n/src/locales/en/home.json
const COPY: Record<string, string> = {
  "home.welcome_screen.greeting.morning": "Good morning, {name}",
  "home.welcome_screen.greeting.afternoon": "Good afternoon, {name}",
  "home.welcome_screen.greeting.evening": "Good evening, {name}",
  "home.welcome_screen.greeting.morning_plain": "Good morning",
  "home.welcome_screen.greeting.afternoon_plain": "Good afternoon",
  "home.welcome_screen.greeting.evening_plain": "Good evening",
  "home.welcome_screen.headline": "Welcome to Variance Workplace!",
  "home.welcome_screen.tagline": "{date} · Here’s to a great day ahead.",
};

vi.mock("@plane/i18n", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      (COPY[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`)),
    currentLocale: "en",
  }),
}));

import {
  WELCOME_SCREEN_EXIT_MS,
  WELCOME_SCREEN_HOLD_MS,
  WelcomeScreen,
  welcomeScreenLeavesAfterMs,
} from "./welcome-screen";
import { WelcomeScreenThumbnail } from "./welcome-screen-thumbnail";

const DESIGNS: TWelcomeScreenDesign[] = ["sunrise", "aurora", "golden-lake", "city-morning"];
const LOGO = "/logo.png";

const setReducedMotion = (reduce: boolean) => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
};

const wait = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

beforeEach(() => {
  vi.useFakeTimers();
  // Monday 30 November 2026, 9 am
  vi.setSystemTime(new Date(2026, 10, 30, 9, 0));
  // jsdom draws nothing: the canvas designs must cope without a 2D context
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  setReducedMotion(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const dialog = () => screen.getByRole("dialog", { name: "Welcome to Variance Workplace!" });

describe("WelcomeScreen", () => {
  it.each(DESIGNS)("%s greets the person, with nothing to click", (design) => {
    render(<WelcomeScreen design={design} name="Priya" logoSrc={LOGO} onClose={vi.fn()} />);
    const root = dialog();
    expect(root.getAttribute("data-design")).toBe(design);
    expect(root.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText("Good morning, Priya")).toBeTruthy();
    const today = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
    expect(today).toContain("Monday");
    expect(screen.getByText(`${today} · Here’s to a great day ahead.`)).toBeTruthy();
    expect(screen.getByText("Variance Workplace")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("draws Variance in the brand colour on a line of its own", () => {
    render(<WelcomeScreen design="aurora" name="Priya" logoSrc={LOGO} onClose={vi.fn()} />);
    const brand = screen.getByText("Variance").parentElement;
    expect(brand?.className).toContain("vws-brandword");
    expect(brand?.previousSibling?.nodeName).toBe("BR");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome toVariance Workplace!");
  });

  it("follows the time of day, and greets without a name when there is none", () => {
    vi.setSystemTime(new Date(2026, 10, 30, 19, 30));
    const { unmount } = render(<WelcomeScreen design="sunrise" name="Priya" logoSrc={LOGO} onClose={vi.fn()} />);
    expect(screen.getByText("Good evening, Priya")).toBeTruthy();
    unmount();
    vi.setSystemTime(new Date(2026, 10, 30, 14, 0));
    render(<WelcomeScreen design="sunrise" name="" logoSrc={LOGO} onClose={vi.fn()} />);
    expect(screen.getByText("Good afternoon")).toBeTruthy();
  });

  it("stays a moment after the last words appear, then leaves by itself", () => {
    // the words of each design finish appearing at different times; it always stays 1.5 s after that
    expect(WELCOME_SCREEN_HOLD_MS).toBe(1500);
    expect(DESIGNS.map(welcomeScreenLeavesAfterMs)).toEqual([6300, 6450, 6950, 6500]);
  });

  it.each(DESIGNS)("%s fades away by itself, opening Home as it goes, then closes once", (design) => {
    const onLeave = vi.fn();
    const onClose = vi.fn();
    render(<WelcomeScreen design={design} name="Priya" logoSrc={LOGO} onLeave={onLeave} onClose={onClose} />);
    const root = dialog();
    wait(welcomeScreenLeavesAfterMs(design) - 1);
    expect(onLeave).not.toHaveBeenCalled();
    expect(root.className).not.toContain("vws-leaving");
    wait(1);
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(root.className).toContain("vws-leaving");
    wait(WELCOME_SCREEN_EXIT_MS - 1);
    expect(onClose).not.toHaveBeenCalled();
    wait(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    // and nothing more afterwards
    wait(10_000);
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Esc leaves early, the same way", () => {
    const onLeave = vi.fn();
    const onClose = vi.fn();
    render(<WelcomeScreen design="golden-lake" name="Priya" logoSrc={LOGO} onLeave={onLeave} onClose={onClose} />);
    const root = dialog();
    wait(1000);
    fireEvent.keyDown(root, { key: "Escape" });
    fireEvent.keyDown(root, { key: "Escape" });
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(root.className).toContain("vws-leaving");
    wait(WELCOME_SCREEN_EXIT_MS);
    expect(onClose).toHaveBeenCalledTimes(1);
    // the timer that would have ended it later does nothing now
    wait(10_000);
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("with less motion it shows the finished welcome for the same time, then goes without a fade", () => {
    setReducedMotion(true);
    const onLeave = vi.fn();
    const onClose = vi.fn();
    render(<WelcomeScreen design="city-morning" name="Priya" logoSrc={LOGO} onLeave={onLeave} onClose={onClose} />);
    wait(welcomeScreenLeavesAfterMs("city-morning") - 1);
    expect(onLeave).not.toHaveBeenCalled();
    wait(1);
    expect(onLeave).toHaveBeenCalledTimes(1);
    wait(10);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("fades in over what is on screen when asked, and leaves the same way", () => {
    const { unmount } = render(<WelcomeScreen design="aurora" name="Priya" logoSrc={LOGO} onClose={vi.fn()} />);
    expect(dialog().className).toBe("vws");
    unmount();
    render(<WelcomeScreen design="aurora" name="Priya" logoSrc={LOGO} fadeIn onClose={vi.fn()} />);
    const root = dialog();
    expect(root.className).toBe("vws vws-fade-in");
    fireEvent.keyDown(root, { key: "Escape" });
    expect(root.className).toBe("vws vws-fade-in vws-leaving");
  });

  it("takes focus and keeps it while it is there", () => {
    render(<WelcomeScreen design="sunrise" name="Priya" logoSrc={LOGO} onClose={vi.fn()} />);
    const root = dialog();
    expect(document.activeElement).toBe(root);
    const tab = fireEvent.keyDown(root, { key: "Tab" });
    // the key was held back, so focus can't wander to the page underneath
    expect(tab).toBe(false);
    expect(document.activeElement).toBe(root);
  });

  it("stops its animation and its timers when it goes away", () => {
    const cancel = vi.spyOn(window, "cancelAnimationFrame");
    const onLeave = vi.fn();
    const onClose = vi.fn();
    const { unmount } = render(
      <WelcomeScreen design="aurora" name="Priya" logoSrc={LOGO} onLeave={onLeave} onClose={onClose} />
    );
    unmount();
    expect(cancel).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    wait(20_000);
    expect(onLeave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("WelcomeScreenThumbnail", () => {
  it.each(DESIGNS)("shows a still of %s", (design) => {
    const { container } = render(<WelcomeScreenThumbnail design={design} className="w-40" />);
    const thumb = container.querySelector(".vws-thumb");
    expect(thumb?.getAttribute("data-design")).toBe(design);
    expect(thumb?.className).toBe("vws-thumb w-40");
    expect(thumb?.getAttribute("aria-hidden")).toBe("true");
  });
});
