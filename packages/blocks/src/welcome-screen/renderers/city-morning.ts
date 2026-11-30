/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** City Morning: the city wakes up, the Variance tower lights floor by floor and its logo sign switches on. */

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
  easeOut,
  hex,
  lerp,
  makeClouds,
  mix,
  ramp,
  rgba,
  seeded,
  setupCanvas,
} from "./utils";

type TWindow = { c: number; r: number; off: number; warm: boolean };
type TBuilding = {
  x: number;
  w: number;
  h: number;
  roof: "antenna" | "step" | "flat";
  wins: TWindow[];
  cols: number;
  rows: number;
};
type TLayerDef = {
  seed: number;
  par: number;
  min: number;
  max: number;
  night: string;
  day: string;
  haze: number;
  win: boolean;
};
type TLayer = { d: TLayerDef; bs: TBuilding[]; nightC: RGB; dayC: RGB };
type TTower = { x: number; w: number; top: number; floors: number };

const LAYERS: TLayerDef[] = [
  { seed: 31, par: 6, min: 0.1, max: 0.3, night: "#1A2652", day: "#B5CCF0", haze: 0.55, win: false },
  { seed: 47, par: 14, min: 0.1, max: 0.4, night: "#131D45", day: "#86A8E6", haze: 0.3, win: true },
  { seed: 59, par: 24, min: 0.06, max: 0.28, night: "#0B1534", day: "#4F7FDA", haze: 0, win: true },
];

export const createCityMorningRenderer = ({ root, pointer: ptr, logo }: TRendererContext): TRenderer => {
  const canvas = root.querySelector<HTMLCanvasElement>(".vws-canvas");
  let C: TSurface | null = null;
  let layers: TLayer[] = [];
  let tower: TTower = { x: 0, w: 0, top: 0, floors: 20 };
  let trees: { x: number; r: number }[] = [];
  let lamps: number[] = [];
  const r0 = seeded(21);
  const stars = Array.from({ length: 140 }, () => ({
    x: r0(),
    y: r0() * 0.55,
    r: 0.3 + r0() * 1.1,
    ph: r0() * 6.28,
    tw: 0.6 + r0() * 2,
  }));
  const cars = Array.from({ length: 18 }, (_, i) => ({ lane: i % 2, off: r0(), sp: 0.045 + r0() * 0.05 }));
  const clouds = makeClouds(seeded(4), 4, 0.14);
  let sprites: TCloudSprite[] | null = null;

  const build = (W: number, H: number) => {
    const narrow = W < 820;
    layers = LAYERS.map((d) => {
      const r = seeded(d.seed);
      const bs: TBuilding[] = [];
      let x = -60;
      while (x < W + 60) {
        const bw = lerp(46, 110, r()) * (narrow ? 0.7 : 1);
        // keep the left half low, under the words
        const cap = narrow ? 0.5 : x / W < 0.5 ? 0.5 : 1;
        const bh = lerp(d.min, d.max, r()) * H * cap;
        const roll = r();
        const b: TBuilding = {
          x,
          w: bw,
          h: bh,
          roof: roll < 0.22 ? "antenna" : roll < 0.5 ? "step" : "flat",
          wins: [],
          cols: 0,
          rows: 0,
        };
        if (d.win) {
          b.cols = Math.max(2, Math.floor((bw - 10) / 14));
          b.rows = Math.max(2, Math.floor((bh - 16) / 18));
          for (let cI = 0; cI < b.cols; cI++) {
            for (let rI = 0; rI < b.rows; rI++) {
              if (r() < 0.55) b.wins.push({ c: cI, r: rI, off: 1.2 + r() * 3.2, warm: r() < 0.8 });
            }
          }
        }
        bs.push(b);
        x += bw + lerp(2, 14, r());
      }
      return { d, bs, nightC: hex(d.night), dayC: hex(d.day) };
    });
    const tw = narrow ? Math.min(W * 0.3, 140) : clamp(W * 0.11, 130, 190);
    tower = { x: narrow ? W * 0.5 - tw / 2 : W * 0.64, w: tw, top: narrow ? H * 0.5 : H * 0.24, floors: 20 };
    const rt = seeded(83);
    trees = [];
    for (let tx = 20; tx < W; tx += 70 + rt() * 60) trees.push({ x: tx, r: 12 + rt() * 10 });
    lamps = [];
    for (let lx = 60; lx < W; lx += 220) lamps.push(lx);
  };

  const resize = () => {
    C = setupCanvas(canvas, 1);
    if (!C) return;
    build(C.w, C.h);
    sprites = cloudSprites(clouds, C.w, "#FFE6D8", "#EDA39A");
  };

  const drawTower = (
    c: CanvasRenderingContext2D,
    t: number,
    day: number,
    top: RGB,
    mid: RGB,
    hor: RGB,
    ground: number
  ) => {
    const T = tower;
    const tx = T.x + ptr.x * -18;
    const tw = T.w;
    const bodyTop = T.top + tw * 0.2;
    const nightGlass = mix(hex("#0D1A3E"), hex("#16285A"), 0.5);
    const gl = c.createLinearGradient(tx, 0, tx + tw, 0);
    gl.addColorStop(0, rgba(mix(nightGlass, mix(top, hex("#1E4BAA"), 0.55), day)));
    gl.addColorStop(0.55, rgba(mix(nightGlass, mix(mid, hex("#5B8FE6"), 0.5), day)));
    gl.addColorStop(1, rgba(mix(nightGlass, mix(hor, hex("#3D70D2"), 0.65), day)));
    c.fillStyle = gl;
    c.beginPath();
    c.moveTo(tx, ground);
    c.lineTo(tx, bodyTop);
    c.lineTo(tx + tw, T.top);
    c.lineTo(tx + tw, ground);
    c.closePath();
    c.fill();

    // floors light up from the ground to the top
    const fh = (ground - bodyTop) / T.floors;
    const lit = T.floors * ease(clamp((t - 1) / 2.2));
    c.globalCompositeOperation = "lighter";
    for (let f = 0; f < Math.ceil(lit); f++) {
      const fy = ground - (f + 1) * fh;
      const edge = clamp(lit - f);
      c.fillStyle = `rgba(120,185,255,${(0.5 - day * 0.32) * edge})`;
      c.fillRect(tx + 5, fy + fh * 0.22, tw - 10, fh * 0.56);
      if (f === Math.ceil(lit) - 1 && lit < T.floors) {
        c.fillStyle = `rgba(255,255,255,${0.75 * edge})`;
        c.fillRect(tx + 5, fy + fh * 0.4, tw - 10, fh * 0.2);
      }
    }
    c.globalCompositeOperation = "source-over";
    c.fillStyle = `rgba(255,255,255,${0.1 + 0.12 * day})`;
    for (let m = 1; m < 6; m++)
      c.fillRect(tx + (tw * m) / 6, bodyTop + (T.top - bodyTop) * (m / 6), 1, ground - bodyTop);
    c.fillStyle = `rgba(255,255,255,${0.18 + 0.25 * day})`;
    c.fillRect(tx + tw - 2, T.top, 2, ground - T.top);
    c.fillStyle = rgba(mix(hex("#0D1A3E"), hex("#1E4BAA"), day));
    c.fillRect(tx + tw * 0.72, T.top - 46, 3, 46);
    c.fillStyle = `rgba(255,90,90,${Math.sin(t * 3.2) > 0 ? 0.95 : 0.3})`;
    c.beginPath();
    c.arc(tx + tw * 0.72 + 1.5, T.top - 48, 2.6, 0, TAU);
    c.fill();

    // the logo sign switches on
    const sp = easeOut(clamp((t - 3) / 0.6));
    if (sp <= 0) return;
    const scx = tx + tw / 2;
    const scy = bodyTop + tw * 0.34;
    const srad = tw * 0.26;
    c.globalCompositeOperation = "lighter";
    const pulse = 0.8 + 0.2 * Math.sin(t * 2.2);
    const sg = c.createRadialGradient(scx, scy, srad * 0.6, scx, scy, srad * 3.4);
    sg.addColorStop(0, `rgba(255,190,110,${0.55 * sp * pulse})`);
    sg.addColorStop(1, "rgba(255,170,90,0)");
    c.fillStyle = sg;
    c.beginPath();
    c.arc(scx, scy, srad * 3.4, 0, TAU);
    c.fill();
    if (t < 4.2) {
      const rp = (t - 3) / 1.2;
      c.strokeStyle = `rgba(255,210,150,${0.8 * (1 - rp)})`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(scx, scy, srad * (1 + rp * 2.6), 0, TAU);
      c.stroke();
    }
    c.globalCompositeOperation = "source-over";
    c.fillStyle = `rgba(255,255,255,${sp})`;
    c.beginPath();
    c.arc(scx, scy, srad * sp, 0, TAU);
    c.fill();
    if (logo && logo.complete && logo.naturalWidth) {
      const lh = srad * 1.45 * sp;
      const lw = (lh * logo.naturalWidth) / logo.naturalHeight;
      c.globalAlpha = sp;
      c.drawImage(logo, scx - lw / 2, scy - lh / 2, lw, lh);
      c.globalAlpha = 1;
    }
  };

  const draw = (t: number) => {
    if (!C) return;
    const { ctx: c, w: W, h: H } = C;
    const narrow = W < 820;
    const ground = H * 0.88;
    const s = clamp((t - 0.2) / 3.8);
    const day = ease(s);
    const night = 1 - day;
    const top = ramp(
      [
        [0, hex("#050B22")],
        [0.45, hex("#33397F")],
        [1, hex("#68A8F0")],
      ],
      s
    );
    const mid = ramp(
      [
        [0, hex("#0E1A40")],
        [0.45, hex("#D98E93")],
        [1, hex("#BCDBF8")],
      ],
      s
    );
    const hor = ramp(
      [
        [0, hex("#1C2A58")],
        [0.45, hex("#FFBF86")],
        [1, hex("#FFF0D8")],
      ],
      s
    );

    const g = c.createLinearGradient(0, 0, 0, ground);
    g.addColorStop(0, rgba(top));
    g.addColorStop(0.62, rgba(mid));
    g.addColorStop(1, rgba(hor));
    c.fillStyle = g;
    c.fillRect(0, 0, W, ground);
    drawStars(c, stars, W, H, t, clamp(1 - s * 1.8));
    drawClouds(c, W, H, t, clouds, sprites, 0.9 * clamp((t - 1) / 2), clamp((s - 0.45) / 0.55), ptr.x * -8);
    const p = ease(clamp((t - 0.5) / 3.8));
    const sr = Math.min(W, H) * 0.06;
    const sx = (narrow ? 0.78 : 0.84) * W + ptr.x * 10;
    const sy = lerp(ground + sr, H * (narrow ? 0.34 : 0.2), p) + ptr.y * 6;
    drawSun(
      c,
      sx,
      sy,
      sr,
      ramp(
        [
          [0, hex("#FF6A3D")],
          [0.5, hex("#FFB56B")],
          [1, hex("#FFF4DA")],
        ],
        p
      ),
      0.4 + 0.6 * p
    );
    drawBirds(c, t, W, H, {
      start: 2,
      dur: 10,
      y: 0.3,
      color: rgba(mix([12, 18, 45], [28, 42, 88], s), 0.8),
      scale: Math.max(0.75, W / 1600),
    });

    // the skyline; night windows switch off one by one
    for (const L of layers) {
      const off = ptr.x * -L.d.par;
      const colour = mix(mix(L.nightC, L.dayC, day), hor, L.d.haze * 0.45);
      for (const b of L.bs) {
        const x = b.x + off;
        const y = ground - b.h;
        c.fillStyle = rgba(colour);
        c.fillRect(x, y, b.w, b.h);
        if (b.roof === "step") c.fillRect(x + b.w * 0.2, y - 12, b.w * 0.6, 12);
        if (b.roof === "antenna") {
          c.fillRect(x + b.w * 0.5 - 1, y - 26, 2, 26);
          c.fillStyle = `rgba(255,80,80,${night * (Math.sin(t * 3 + b.x) > 0 ? 0.95 : 0.25)})`;
          c.beginPath();
          c.arc(x + b.w * 0.5, y - 27, 2, 0, TAU);
          c.fill();
        }
        if (!b.wins.length) continue;
        const cw = (b.w - 10) / b.cols;
        const rh = (b.h - 16) / b.rows;
        for (const wn of b.wins) {
          const wx = x + 5 + wn.c * cw + 2;
          const wy = y + 8 + wn.r * rh + 3;
          const lit = clamp((wn.off - t) / 0.3);
          if (lit > 0) {
            c.fillStyle = wn.warm ? `rgba(255,214,140,${0.9 * lit})` : `rgba(170,215,255,${0.8 * lit})`;
            c.fillRect(wx, wy, cw - 4, rh - 7);
          } else if (day > 0.2) {
            c.fillStyle = `rgba(225,238,255,${0.22 * day})`;
            c.fillRect(wx, wy, cw - 4, rh - 7);
          }
        }
      }
    }
    drawTower(c, t, day, top, mid, hor, ground);

    // the street: pavement, road, trees, lamps and traffic
    c.fillStyle = rgba(mix(hex("#121B3A"), hex("#93A7CC"), day));
    c.fillRect(0, ground, W, (H - ground) * 0.25);
    c.fillStyle = rgba(mix(hex("#0A1128"), hex("#5C6F96"), day));
    c.fillRect(0, ground + (H - ground) * 0.25, W, H - ground);
    c.fillStyle = `rgba(255,255,255,${0.25 + 0.2 * day})`;
    for (let dx = -((t * 40) % 60); dx < W; dx += 60) c.fillRect(dx, ground + (H - ground) * 0.62, 28, 2);
    const treeColour = rgba(mix(hex("#0A1A30"), hex("#2E8F8C"), day));
    for (const tr of trees) {
      c.fillStyle = treeColour;
      c.fillRect(tr.x - 1.5, ground - tr.r, 3, tr.r);
      c.beginPath();
      c.arc(tr.x, ground - tr.r * 1.5, tr.r, 0, TAU);
      c.fill();
    }
    for (const lx of lamps) {
      c.fillStyle = rgba(mix(hex("#1A2550"), hex("#51638C"), day));
      c.fillRect(lx, ground - 46, 2, 46);
      if (night > 0.05) {
        const lg = c.createRadialGradient(lx, ground - 44, 0, lx, ground - 20, 70);
        lg.addColorStop(0, `rgba(255,214,150,${0.5 * night})`);
        lg.addColorStop(1, "rgba(255,214,150,0)");
        c.fillStyle = lg;
        c.fillRect(lx - 70, ground - 114, 140, 140);
      }
    }
    c.globalCompositeOperation = "lighter";
    for (const car of cars) {
      const dir = car.lane ? -1 : 1;
      const u = ((((car.off + t * car.sp * dir) % 1.2) + 1.2) % 1.2) - 0.1;
      const x = u * W;
      const y = ground + (H - ground) * (car.lane ? 0.8 : 0.45);
      const la = 0.3 + 0.7 * night;
      const col: RGB = car.lane ? [255, 70, 70] : [255, 236, 190];
      const tg = c.createLinearGradient(x - dir * 80, 0, x, 0);
      tg.addColorStop(0, rgba(col, 0));
      tg.addColorStop(1, rgba(col, 0.35 * la));
      c.fillStyle = tg;
      c.fillRect(Math.min(x, x - dir * 80), y - 1.5, 80, 3);
      c.fillStyle = rgba(col, 0.95 * la);
      c.beginPath();
      c.arc(x, y, 2.4, 0, TAU);
      c.fill();
      c.fillStyle = rgba(col, 0.25 * la);
      c.beginPath();
      c.arc(x, y, 8, 0, TAU);
      c.fill();
    }
    c.globalCompositeOperation = "source-over";
    const hz = c.createLinearGradient(0, ground - H * 0.12, 0, ground);
    hz.addColorStop(0, "rgba(255,255,255,0)");
    hz.addColorStop(1, `rgba(255,248,240,${0.16 * day})`);
    c.fillStyle = hz;
    c.fillRect(0, ground - H * 0.12, W, H * 0.12);
  };

  return { resize, draw };
};
