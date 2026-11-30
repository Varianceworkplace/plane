/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Golden Lake: a cinematic sunrise over misty mountains, mirrored in a lake. */

import type { RGB, TCloudSprite, TRenderer, TRendererContext, TSurface } from "./utils";
import {
  TAU,
  clamp,
  cloudSprites,
  drawBirds,
  drawClouds,
  drawStars,
  drawSun,
  ease,
  hex,
  lerp,
  makeClouds,
  mix,
  noise1,
  ramp,
  rgba,
  ridge,
  seeded,
  setupCanvas,
} from "./utils";

type TMountain = {
  n: (x: number) => number;
  base: number;
  amp: number;
  f: number;
  par: number;
  night: RGB;
  day: RGB;
  haze: number;
  rim: number;
};

const MOUNTAINS: TMountain[] = [
  {
    n: noise1(3),
    base: 0.2,
    amp: 0.1,
    f: 2.6,
    par: 6,
    night: hex("#1B2756"),
    day: hex("#9CBCEF"),
    haze: 0.65,
    rim: 0.4,
  },
  {
    n: noise1(7),
    base: 0.14,
    amp: 0.08,
    f: 3.4,
    par: 12,
    night: hex("#152048"),
    day: hex("#6E9BE5"),
    haze: 0.42,
    rim: 0.28,
  },
  {
    n: noise1(13),
    base: 0.085,
    amp: 0.06,
    f: 4.6,
    par: 20,
    night: hex("#0E1838"),
    day: hex("#3D70D2"),
    haze: 0.2,
    rim: 0.14,
  },
  {
    n: noise1(17),
    base: 0.032,
    amp: 0.035,
    f: 6.5,
    par: 30,
    night: hex("#08102A"),
    day: hex("#1E4BAA"),
    haze: 0,
    rim: 0,
  },
];

const ghosts: [number, number, RGB, number][] = [
  [0.35, 0.5, [255, 200, 120], 0.1],
  [0.62, 0.22, [120, 200, 255], 0.08],
  [0.9, 0.8, [255, 170, 110], 0.05],
  [1.25, 0.35, [160, 140, 255], 0.07],
  [1.55, 0.15, [255, 255, 255], 0.09],
];

export const createGoldenLakeRenderer = ({ root, pointer: ptr }: TRendererContext): TRenderer => {
  const canvas = root.querySelector<HTMLCanvasElement>(".vws-canvas");
  let C: TSurface | null = null;
  const r = seeded(5);
  const stars = Array.from({ length: 170 }, () => ({
    x: r(),
    y: r() * 0.62,
    r: 0.3 + r() * 1.1,
    ph: r() * 6.28,
    tw: 0.6 + r() * 2,
  }));
  const motes = Array.from({ length: 36 }, () => ({
    x: r(),
    y: 0.15 + r() * 0.5,
    ph: r() * 6.28,
    sp: 0.2 + r() * 0.6,
    s: 0.6 + r() * 1.4,
  }));
  const shimmer = Array.from({ length: 80 }, () => ({ x: r(), y: r(), w: 6 + r() * 28, ph: r() * 6.28 }));
  const clouds = makeClouds(seeded(9), 5, 0.16);
  let sprites: TCloudSprite[] | null = null;

  const ridgeY = (m: TMountain, x: number, W: number, H: number, lakeY: number) =>
    lakeY - m.base * H - m.amp * H * (ridge(m.n, (x / W) * m.f + 10) - 0.5) * 2.4;
  const mountainPath = (
    c: CanvasRenderingContext2D,
    m: TMountain,
    W: number,
    H: number,
    lakeY: number,
    off: number
  ) => {
    c.beginPath();
    c.moveTo(-60, lakeY);
    for (let x = -60; x <= W + 60; x += 6) c.lineTo(x, ridgeY(m, x - off, W, H, lakeY));
    c.lineTo(W + 60, lakeY);
    c.closePath();
  };
  const ridgeLine = (c: CanvasRenderingContext2D, m: TMountain, W: number, H: number, lakeY: number, off: number) => {
    c.beginPath();
    for (let x = -60; x <= W + 60; x += 6) {
      const y = ridgeY(m, x - off, W, H, lakeY);
      if (x === -60) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
  };

  const resize = () => {
    C = setupCanvas(canvas, 1);
    if (C) sprites = cloudSprites(clouds, C.w, "#FFE2DA", "#E896A3");
  };

  const draw = (t: number) => {
    if (!C) return;
    const { ctx: c, w: W, h: H } = C;
    const narrow = W < 820;
    const lakeY = H * 0.8;
    const s = clamp((t - 0.2) / 4.6);
    const day = ease(s);
    const top = ramp(
      [
        [0, hex("#040918")],
        [0.45, hex("#1D2259")],
        [1, hex("#4F93E8")],
      ],
      s
    );
    const mid = ramp(
      [
        [0, hex("#0C1738")],
        [0.45, hex("#6B3F80")],
        [1, hex("#A6CCF5")],
      ],
      s
    );
    const hor = ramp(
      [
        [0, hex("#1C2853")],
        [0.45, hex("#FF8A57")],
        [1, hex("#FFDDA8")],
      ],
      s
    );

    let g = c.createLinearGradient(0, 0, 0, lakeY);
    g.addColorStop(0, rgba(top));
    g.addColorStop(0.6, rgba(mid));
    g.addColorStop(1, rgba(hor));
    c.fillStyle = g;
    c.fillRect(0, 0, W, lakeY);
    drawStars(c, stars, W, H, t, clamp(1 - s * 1.8), ptr.x * -5);
    drawClouds(c, W, H, t, clouds, sprites, 0.9 * clamp((t - 1.2) / 2), clamp((s - 0.45) / 0.55), ptr.x * -10);

    // the sun and its rays
    const p = ease(clamp((t - 0.4) / 4.2));
    const sr = Math.min(W, H) * 0.068;
    const sx = (narrow ? 0.5 : 0.66) * W + ptr.x * 16;
    const sy = lerp(lakeY + sr * 1.3, H * (narrow ? 0.18 : 0.25), p) + ptr.y * 8;
    const vis = clamp((lakeY - sy) / (H * 0.3));
    const core = ramp(
      [
        [0, hex("#FF5233")],
        [0.5, hex("#FFAE63")],
        [1, hex("#FFF6DE")],
      ],
      p
    );
    if (vis > 0.15) {
      c.globalCompositeOperation = "lighter";
      const ra = (vis - 0.15) / 0.85;
      const L = Math.max(W, H) * 1.1;
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * TAU + t * 0.025;
        const wd = 0.035 + 0.02 * Math.sin(k * 2.3);
        const al = 0.09 * ra * (0.55 + 0.45 * Math.sin(t * 0.7 + k * 1.9));
        const rg = c.createRadialGradient(sx, sy, sr, sx, sy, L);
        rg.addColorStop(0, `rgba(255,228,170,${al})`);
        rg.addColorStop(1, "rgba(255,228,170,0)");
        c.fillStyle = rg;
        c.beginPath();
        c.moveTo(sx, sy);
        c.arc(sx, sy, L, a - wd, a + wd);
        c.closePath();
        c.fill();
      }
      c.globalCompositeOperation = "source-over";
    }
    drawSun(c, sx, sy, sr, core, 0.3 + 0.7 * vis);
    drawBirds(c, t, W, H, {
      start: 2.2,
      dur: 11,
      y: 0.33,
      color: rgba(mix([12, 18, 45], [28, 42, 88], s), 0.85),
      scale: Math.max(0.8, W / 1440),
    });

    // mountains, lit along the ridge, with mist between them
    const colour = (m: TMountain) => mix(mix(m.night, m.day, day), hor, m.haze * 0.5);
    MOUNTAINS.forEach((m, i) => {
      const off = ptr.x * -m.par;
      mountainPath(c, m, W, H, lakeY, off);
      c.fillStyle = rgba(colour(m));
      c.fill();
      if (m.rim && vis > 0) {
        ridgeLine(c, m, W, H, lakeY, off);
        c.strokeStyle = `rgba(255,205,150,${m.rim * vis})`;
        c.lineWidth = 1.3;
        c.stroke();
      }
      if (i === 1 || i === 2) {
        const mistTop = lakeY - H * (0.12 - i * 0.03);
        const mg = c.createLinearGradient(0, mistTop, 0, lakeY);
        mg.addColorStop(0, "rgba(255,245,235,0)");
        mg.addColorStop(0.7, `rgba(255,240,230,${0.14 * s * (0.8 + 0.2 * Math.sin(t * 0.5 + i))})`);
        mg.addColorStop(1, "rgba(255,245,235,0)");
        c.fillStyle = mg;
        c.fillRect(0, mistTop, W, lakeY - mistTop);
      }
    });

    // the lake: mirrored mountains, the sun's shimmering streak, sparkles
    g = c.createLinearGradient(0, lakeY, 0, H);
    g.addColorStop(0, rgba(mix(hor, mid, 0.35)));
    g.addColorStop(1, rgba(mix(top, [8, 14, 40], 0.45)));
    c.fillStyle = g;
    c.fillRect(0, lakeY, W, H - lakeY);
    c.save();
    c.beginPath();
    c.rect(0, lakeY, W, H - lakeY);
    c.clip();
    c.globalAlpha = 0.34;
    c.translate(0, lakeY * 2);
    c.scale(1, -1);
    for (const m of MOUNTAINS.slice(1)) {
      mountainPath(c, m, W, H, lakeY, ptr.x * -m.par);
      c.fillStyle = rgba(colour(m));
      c.fill();
    }
    c.restore();
    if (vis > 0) {
      c.globalCompositeOperation = "lighter";
      for (let y = lakeY + 1; y < H; y += 2) {
        const d = (y - lakeY) / (H - lakeY);
        const n =
          0.5 +
          0.5 *
            (Math.sin(y * 0.37 + t * 3.1) * 0.5 +
              Math.sin(y * 0.11 - t * 1.3) * 0.35 +
              Math.sin(y * 0.73 + t * 4.7) * 0.15);
        const wv = sr * (1 + d * 3.6) * (0.35 + 0.65 * n);
        const al = 0.34 * (1 - d * 0.7) * vis * (0.5 + 0.5 * Math.sin(y * 1.7 + t * 5));
        const ox = Math.sin(y * 0.09 - t * 1.8) * 6;
        c.fillStyle = rgba(core, al);
        c.fillRect(sx - wv / 2 + ox, y, wv * 0.62, 1);
        c.fillRect(sx - wv / 2 + ox + wv * 0.7, y, wv * 0.3, 1);
      }
      c.globalCompositeOperation = "source-over";
    }
    for (const sh of shimmer) {
      c.fillStyle = `rgba(255,255,255,${(0.5 + 0.5 * Math.sin(t * 2 + sh.ph)) * 0.14 * (0.3 + 0.7 * s)})`;
      c.fillRect(sh.x * W, lakeY + sh.y * (H - lakeY), sh.w, 1);
    }
    c.fillStyle = `rgba(255,235,210,${0.28 * s})`;
    c.fillRect(0, lakeY, W, 1);

    // lens flare and drifting glints
    c.globalCompositeOperation = "lighter";
    if (vis > 0.3) {
      const fx = W / 2 - sx;
      const fy = H / 2 - sy;
      const fa = (vis - 0.3) / 0.7;
      for (const [k, size, colourOf, alpha] of ghosts) {
        const gx = sx + fx * k;
        const gy = sy + fy * k;
        const R = sr * size * 1.6;
        const gg = c.createRadialGradient(gx, gy, 0, gx, gy, R);
        gg.addColorStop(0, rgba(colourOf, alpha * fa));
        gg.addColorStop(0.7, rgba(colourOf, alpha * 0.5 * fa));
        gg.addColorStop(1, rgba(colourOf, 0));
        c.fillStyle = gg;
        c.beginPath();
        c.arc(gx, gy, R, 0, TAU);
        c.fill();
      }
    }
    const ma = clamp((t - 2.5) / 1.5) * s;
    if (ma > 0) {
      for (const m of motes) {
        const mx = (m.x + Math.sin(t * m.sp + m.ph) * 0.02) * W;
        const my = ((((m.y - t * 0.004 * m.sp) % 0.7) + 0.7) % 0.7) * H + H * 0.1;
        const a = ma * (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 2.4 + m.ph)));
        c.fillStyle = `rgba(255,240,200,${0.15 * a})`;
        c.beginPath();
        c.arc(mx, my, m.s * 4, 0, TAU);
        c.fill();
        c.fillStyle = `rgba(255,250,230,${0.85 * a})`;
        c.beginPath();
        c.arc(mx, my, m.s, 0, TAU);
        c.fill();
      }
    }
    c.globalCompositeOperation = "source-over";
    g = c.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.85);
    g.addColorStop(0, "rgba(5,10,30,0)");
    g.addColorStop(1, "rgba(5,10,30,0.32)");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  };

  return { resize, draw };
};
