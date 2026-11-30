/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Small painting helpers shared by the canvas welcome screens. */

export type RGB = [number, number, number];

/** The pointer over the welcome screen: target (`tx`, `ty`) and smoothed (`x`, `y`) in -1..1, `px`/`py` in pixels. */
export type TPointer = { x: number; y: number; tx: number; ty: number; px: number; py: number };

export type TSurface = { ctx: CanvasRenderingContext2D; w: number; h: number };

export type TRenderer = { resize: () => void; draw: (t: number) => void };

export type TRendererContext = {
  /** The welcome screen's root element; renderers find their canvases (and the logo) inside it. */
  root: HTMLElement;
  pointer: TPointer;
  logo: HTMLImageElement | null;
  reduceMotion: boolean;
};

export const TAU = Math.PI * 2;

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);

export const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
export const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const rgba = (c: RGB, a = 1): string => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** A repeatable random sequence, so a scene looks the same every time it plays. */
export const seeded = (seed: number): (() => number) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

/** The colour at `t` along colour stops `[[t, colour], …]`. */
export const ramp = (stops: [number, RGB][], t: number): RGB => {
  const first = stops[0];
  if (t <= first[0]) return first[1];
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i];
    if (t <= t1) {
      const [t0, c0] = stops[i - 1];
      return mix(c0, c1, (t - t0) / (t1 - t0));
    }
  }
  return stops[stops.length - 1][1];
};

/** Smooth 1D value noise. */
export const noise1 = (seed: number): ((x: number) => number) => {
  const r = seeded(seed);
  const v: number[] = [];
  for (let i = 0; i < 512; i++) v.push(r());
  return (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const a = v[i & 511];
    const b = v[(i + 1) & 511];
    const u = f * f * (3 - 2 * f);
    return a + (b - a) * u;
  };
};

/** Layered noise for mountain ridges, 0..1. */
export const ridge = (n: (x: number) => number, x: number): number => {
  let s = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < 5; o++) {
    s += n(x * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return s / norm;
};

/** Sizes the canvas to its box (capped pixel ratio) and returns a context drawing in CSS pixels. */
export const setupCanvas = (canvas: HTMLCanvasElement | null, scale = 1): TSurface | null => {
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * scale;
  canvas.width = Math.max(1, Math.round(r.width * dpr));
  canvas.height = Math.max(1, Math.round(r.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: r.width, h: r.height };
};

// ---------------------------------------------------------------- clouds

type TCloudBlob = { dx: number; dy: number; r: number };
export type TCloud = { x: number; y: number; s: number; sp: number; blobs: TCloudBlob[] };
export type TCloudSprite = { cx: number; cy: number; dawn: HTMLCanvasElement; day: HTMLCanvasElement };

export const makeClouds = (r: () => number, n: number, yMax: number): TCloud[] => {
  const out: TCloud[] = [];
  for (let k = 0; k < n; k++) {
    const blobs: TCloudBlob[] = [];
    for (let i = 0; i < 7; i++) {
      blobs.push({
        dx: (i - 3) * 22 + (r() - 0.5) * 10,
        dy: -Math.sin((i / 6) * Math.PI) * 20 * (0.6 + r() * 0.6),
        r: 20 + r() * 18,
      });
    }
    out.push({ x: r(), y: 0.05 + r() * yMax, s: 0.55 + r() * 0.5, sp: 0.003 + r() * 0.004, blobs });
  }
  return out;
};

/** Paints each cloud once into a soft sprite (a dawn and a daylight version); frames only move them. */
export const cloudSprites = (
  clouds: TCloud[],
  width: number,
  dawnTop: string,
  dawnBottom: string
): TCloudSprite[] | null => {
  const k = Math.max(0.6, width / 1440);
  const sprites: TCloudSprite[] = [];
  for (const cl of clouds) {
    const u = cl.s * k * 1.4;
    const w = Math.ceil(320 * u + 60);
    const h = Math.ceil(150 * u + 60);
    const cx = w / 2;
    const cy = h - (44 * u + 30);
    const paint = (top: string, bottom: string): HTMLCanvasElement | null => {
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const c = cv.getContext("2d");
      if (!c) return null;
      c.filter = `blur(${Math.max(2, Math.round(4 * k))}px)`;
      const g = c.createLinearGradient(0, cy - 60 * u, 0, cy + 30 * u);
      g.addColorStop(0, top);
      g.addColorStop(1, bottom);
      c.fillStyle = g;
      c.beginPath();
      for (const b of cl.blobs) {
        const bx = cx + b.dx * u;
        const by = cy + b.dy * u;
        c.moveTo(bx + b.r * u * 1.2, by);
        c.arc(bx, by, b.r * u * 1.2, 0, TAU);
      }
      c.fill();
      return cv;
    };
    const dawn = paint(dawnTop, dawnBottom);
    const day = paint("#FFFFFF", "#D9E6F7");
    if (!dawn || !day) return null;
    sprites.push({ cx, cy, dawn, day });
  }
  return sprites;
};

export const drawClouds = (
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
  clouds: TCloud[],
  sprites: TCloudSprite[] | null,
  alpha: number,
  dayMix: number,
  shift: number
): void => {
  if (alpha <= 0 || !sprites) return;
  clouds.forEach((cl, i) => {
    const sp = sprites[i];
    const x = (((cl.x + t * cl.sp) % 1.3) - 0.15) * W + shift;
    const y = cl.y * H;
    if (dayMix < 1) {
      c.globalAlpha = alpha * (1 - dayMix);
      c.drawImage(sp.dawn, x - sp.cx, y - sp.cy);
    }
    if (dayMix > 0) {
      c.globalAlpha = alpha * dayMix;
      c.drawImage(sp.day, x - sp.cx, y - sp.cy);
    }
  });
  c.globalAlpha = 1;
};

// ---------------------------------------------------------------- birds and the sun

const FLOCK = [
  { ox: 0, oy: 0, ph: 0 },
  { ox: 26, oy: -12, ph: 1.3 },
  { ox: 30, oy: 14, ph: 2.1 },
  { ox: 56, oy: -22, ph: 0.7 },
  { ox: 60, oy: 24, ph: 2.9 },
  { ox: 92, oy: 4, ph: 1.8 },
];

export const drawBirds = (
  c: CanvasRenderingContext2D,
  t: number,
  W: number,
  H: number,
  o: { start: number; dur: number; y: number; color: string; scale: number }
): void => {
  const p = (t - o.start) / o.dur;
  if (p < 0 || p > 1) return;
  const bx = lerp(-0.1, 1.1, p) * W;
  const by = o.y * H - p * H * 0.05 + Math.sin(t * 0.9) * 6;
  const s = o.scale;
  c.strokeStyle = o.color;
  c.lineWidth = 1.8;
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const b of FLOCK) {
    const x = bx - b.ox * s;
    const y = by + b.oy * s;
    const f = Math.sin(t * 10 + b.ph) * 0.5 + 0.5;
    const wy = f * 7 * s;
    const ww = 9 * s;
    c.beginPath();
    c.moveTo(x - ww, y - wy + 2);
    c.quadraticCurveTo(x - ww * 0.4, y - wy * 0.3 - 3 * s, x, y);
    c.quadraticCurveTo(x + ww * 0.4, y - wy * 0.3 - 3 * s, x + ww, y - wy + 2);
    c.stroke();
  }
};

export const drawSun = (
  c: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  sr: number,
  core: RGB,
  glow: number
): void => {
  c.globalCompositeOperation = "lighter";
  let g = c.createRadialGradient(sx, sy, 0, sx, sy, sr * 10);
  g.addColorStop(0, rgba([255, 190, 110], 0.45 * glow));
  g.addColorStop(0.25, rgba([255, 150, 90], 0.18 * glow));
  g.addColorStop(1, "rgba(255,140,80,0)");
  c.fillStyle = g;
  c.fillRect(sx - sr * 10, sy - sr * 10, sr * 20, sr * 20);
  g = c.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.4);
  g.addColorStop(0, rgba(core, 0.9));
  g.addColorStop(0.42, rgba(core, 0.5));
  g.addColorStop(1, rgba(core, 0));
  c.fillStyle = g;
  c.beginPath();
  c.arc(sx, sy, sr * 2.4, 0, TAU);
  c.fill();
  c.globalCompositeOperation = "source-over";
  g = c.createRadialGradient(sx, sy - sr * 0.25, 0, sx, sy, sr);
  g.addColorStop(0, "#FFFFFF");
  g.addColorStop(0.5, rgba(mix(core, [255, 255, 255], 0.5)));
  g.addColorStop(1, rgba(core));
  c.fillStyle = g;
  c.beginPath();
  c.arc(sx, sy, sr, 0, TAU);
  c.fill();
};

export const drawStars = (
  c: CanvasRenderingContext2D,
  stars: { x: number; y: number; r: number; ph: number; tw: number }[],
  W: number,
  H: number,
  t: number,
  alpha: number,
  shift = 0
): void => {
  if (alpha <= 0) return;
  for (const st of stars) {
    c.fillStyle = `rgba(235,240,255,${alpha * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * st.tw + st.ph)))})`;
    c.beginPath();
    c.arc(st.x * W + shift, st.y * H, st.r, 0, TAU);
    c.fill();
  }
};
