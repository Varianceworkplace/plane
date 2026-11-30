/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Aurora: northern lights on a blurred canvas, stars, a shooting star, the bulb's spark burst and rising embers. */

import type { RGB, TRenderer, TRendererContext, TSurface } from "./utils";
import { TAU, clamp, easeOut, hex, rgba, seeded, setupCanvas } from "./utils";

type TRibbon = { base: number; amp: number; h: number; c: RGB; a: number; sp: number; f: number; ph: number };
type TSpark = { x: number; y: number; vx: number; vy: number; life: number; age: number; r: number; c: RGB };
type TEmber = { x: number; y: number; v: number; ph: number; r: number; c: RGB };

const RIBBONS: TRibbon[] = [
  { base: 0.22, amp: 0.06, h: 0.32, c: hex("#3B7DDD"), a: 0.9, sp: 0.05, f: 1.3, ph: 0 },
  { base: 0.31, amp: 0.05, h: 0.26, c: hex("#3CC4C9"), a: 0.8, sp: 0.035, f: 1.9, ph: 2.1 },
  { base: 0.16, amp: 0.05, h: 0.22, c: hex("#7B5BE0"), a: 0.6, sp: 0.028, f: 1.0, ph: 4.2 },
  { base: 0.42, amp: 0.035, h: 0.12, c: hex("#F7931E"), a: 0.32, sp: 0.04, f: 2.4, ph: 1.3 },
];

const curveY = (rb: TRibbon, x: number, t: number) =>
  rb.base +
  rb.amp * Math.sin((x * rb.f + t * rb.sp) * TAU + rb.ph) +
  rb.amp * 0.5 * Math.sin((x * rb.f * 2.3 - t * rb.sp * 1.7) * TAU + rb.ph * 1.7);

export const createAuroraRenderer = ({ root, pointer: ptr, reduceMotion }: TRendererContext): TRenderer => {
  const blurCanvas = root.querySelector<HTMLCanvasElement>(".vws-au-blur");
  const sharpCanvas = root.querySelector<HTMLCanvasElement>(".vws-au-sharp");
  let B: TSurface | null = null;
  let S: TSurface | null = null;
  const r = seeded(11);
  const stars = Array.from({ length: 280 }, () => ({
    x: r(),
    y: r(),
    r: 0.3 + r() * 1.3,
    tw: 0.5 + r() * 2.5,
    ph: r() * 6.28,
    d: 0.2 + r() * 0.8,
  }));
  const embers: TEmber[] = [];
  let sparks: TSpark[] | null = null;
  let last = 0;

  const resize = () => {
    B = setupCanvas(blurCanvas, 0.5);
    S = setupCanvas(sharpCanvas, 1);
  };

  const drawAurora = (t: number) => {
    if (!B) return;
    const { ctx: b, w, h } = B;
    b.clearRect(0, 0, w, h);
    const fade = easeOut(clamp((t - 0.2) / 2.6));
    if (fade <= 0) return;
    b.globalCompositeOperation = "lighter";
    const ox = ptr.x * -26;
    for (const rb of RIBBONS) {
      const N = 64;
      const tops: number[] = [];
      b.beginPath();
      for (let i = 0; i <= N; i++) {
        const x = i / N;
        const y = curveY(rb, x, t) * h;
        const X = x * w * 1.1 - w * 0.05 + ox;
        tops.push(y);
        if (i) b.lineTo(X, y);
        else b.moveTo(X, y);
      }
      for (let j = N; j >= 0; j--) {
        const x = j / N;
        const X = x * w * 1.1 - w * 0.05 + ox;
        b.lineTo(X, tops[j] + rb.h * h * (0.65 + 0.35 * Math.sin((x * 3.1 + t * rb.sp * 2) * TAU + rb.ph)));
      }
      b.closePath();
      const g = b.createLinearGradient(0, (rb.base - rb.amp) * h, 0, (rb.base + rb.amp + rb.h) * h);
      g.addColorStop(0, rgba(rb.c, 0));
      g.addColorStop(0.16, rgba(rb.c, rb.a * fade));
      g.addColorStop(0.5, rgba(rb.c, rb.a * 0.35 * fade));
      g.addColorStop(1, rgba(rb.c, 0));
      b.fillStyle = g;
      b.fill();
    }
    // the curtain's vertical rays
    for (let k = 0; k < 40; k++) {
      const rb = RIBBONS[k % 3];
      const x = (k * 0.0297 + t * 0.006 * ((k % 3) + 1)) % 1;
      const X = x * w * 1.1 - w * 0.05 + ox;
      const y = curveY(rb, x, t) * h;
      const len = rb.h * h * (0.8 + 0.6 * Math.sin(k * 1.7 + t * 0.6));
      const g = b.createLinearGradient(0, y, 0, y + len);
      g.addColorStop(0, rgba(rb.c, 0));
      g.addColorStop(0.2, rgba(rb.c, 0.55 * fade));
      g.addColorStop(1, rgba(rb.c, 0));
      b.fillStyle = g;
      b.fillRect(X, y, 3 + (k % 4), len);
    }
    b.globalCompositeOperation = "source-over";
  };

  const draw = (t: number) => {
    const dt = Math.min(0.05, Math.max(0, t - last));
    last = t;
    drawAurora(t);
    if (!S) return;
    const { ctx: s, w: W, h: H } = S;
    s.clearRect(0, 0, W, H);

    const starsIn = clamp(t / 1.2);
    for (const st of stars) {
      const a = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * st.tw + st.ph))) * starsIn;
      s.fillStyle = `rgba(230,238,255,${a * 0.9})`;
      s.beginPath();
      s.arc(st.x * W + ptr.x * -12 * st.d, st.y * H * 0.9 + ptr.y * -8 * st.d, st.r, 0, TAU);
      s.fill();
    }

    // a shooting star every few seconds
    if (t > 1.4 && !reduceMotion) {
      const cycle = Math.floor((t - 1.4) / 7);
      const sc = (t - 1.4) % 7;
      if (sc < 0.9) {
        const p = sc / 0.9;
        const x0 = W * (0.12 + ((cycle * 0.37) % 0.55));
        const y0 = H * (0.08 + ((cycle * 0.13) % 0.12));
        const xs = x0 + p * W * 0.32;
        const ys = y0 + p * H * 0.15;
        const g = s.createLinearGradient(xs - 140, ys - 66, xs, ys);
        g.addColorStop(0, "rgba(255,255,255,0)");
        g.addColorStop(1, `rgba(255,255,255,${0.95 * (1 - p)})`);
        s.strokeStyle = g;
        s.lineWidth = 2;
        s.lineCap = "round";
        s.beginPath();
        s.moveTo(xs - 140, ys - 66);
        s.lineTo(xs, ys);
        s.stroke();
      }
    }

    // the bulb lights up: a burst of sparks from where it is on screen
    if (t >= 2.2 && !sparks) {
      sparks = [];
      const bulb = root.querySelector(".vws-au-bulb");
      if (bulb && !reduceMotion) {
        const host = root.getBoundingClientRect();
        const br = bulb.getBoundingClientRect();
        const cx = br.left + br.width / 2 - host.left;
        const cy = br.top + br.height / 2 - host.top;
        const pr = seeded(77);
        const colours = [hex("#FFD08A"), hex("#F7931E"), hex("#FFF4DC"), hex("#7FD8DC")];
        for (let q = 0; q < 110; q++) {
          const angle = pr() * TAU;
          const speed = 70 + pr() * 420;
          sparks.push({
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 40,
            life: 1.1 + pr() * 1.3,
            age: 0,
            r: 0.8 + pr() * 2,
            c: colours[q % 4],
          });
        }
      }
    }
    s.globalCompositeOperation = "lighter";
    for (const p of sparks ?? []) {
      if (p.age > p.life) continue;
      p.age += dt;
      p.vx *= Math.pow(0.18, dt);
      p.vy = p.vy * Math.pow(0.18, dt) + 30 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const a = 1 - p.age / p.life;
      s.fillStyle = rgba(p.c, 0.18 * a);
      s.beginPath();
      s.arc(p.x, p.y, p.r * 4, 0, TAU);
      s.fill();
      s.fillStyle = rgba(p.c, 0.95 * a);
      s.beginPath();
      s.arc(p.x, p.y, p.r, 0, TAU);
      s.fill();
    }

    // embers drifting up once the welcome is there
    if (t > 3 && !reduceMotion) {
      while (embers.length < 46) {
        embers.push({
          x: Math.random(),
          y: 1.05 + Math.random() * 0.2,
          v: 0.02 + Math.random() * 0.05,
          ph: Math.random() * 6.28,
          r: 0.6 + Math.random() * 1.6,
          c: Math.random() < 0.6 ? hex("#FFC27A") : hex("#8FD4FF"),
        });
      }
      for (const e of embers) {
        e.y -= e.v * dt;
        if (e.y < -0.05) {
          e.y = 1.05;
          e.x = Math.random();
        }
        const ex = (e.x + Math.sin(t * 0.6 + e.ph) * 0.01) * W;
        const ey = e.y * H;
        const a = clamp((t - 3) / 1.5) * (0.35 + 0.35 * Math.sin(t * 2 + e.ph));
        s.fillStyle = rgba(e.c, 0.15 * a);
        s.beginPath();
        s.arc(ex, ey, e.r * 4, 0, TAU);
        s.fill();
        s.fillStyle = rgba(e.c, 0.9 * a);
        s.beginPath();
        s.arc(ex, ey, e.r, 0, TAU);
        s.fill();
      }
    }

    // a soft light under the pointer
    if (ptr.px > -999) {
      const g = s.createRadialGradient(ptr.px, ptr.py, 0, ptr.px, ptr.py, 280);
      g.addColorStop(0, "rgba(120,170,255,0.09)");
      g.addColorStop(1, "rgba(120,170,255,0)");
      s.fillStyle = g;
      s.fillRect(ptr.px - 280, ptr.py - 280, 560, 560);
    }
    s.globalCompositeOperation = "source-over";
  };

  return { resize, draw };
};
