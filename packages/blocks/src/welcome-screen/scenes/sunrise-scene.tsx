/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { seeded } from "../renderers/utils";

/** Sunrise is drawn with CSS: night sky, the sun rising behind three hills, clouds, birds and light motes. */

const random = seeded(7);
const STARS = Array.from({ length: 38 }, (_, i) => ({
  id: `star-${i}`,
  x: (2 + random() * 96).toFixed(2),
  y: (2 + random() * 50).toFixed(2),
  r: Number((1.2 + random() * 1.8).toFixed(1)),
  v: i % 4,
}));
const MOTES = Array.from({ length: 16 }, (_, i) => ({
  id: `mote-${i}`,
  x: (6 + random() * 88).toFixed(2),
  y: (64 + random() * 28).toFixed(2),
  v: i % 4,
}));

const BIRD_PATH = "M1 10 Q7 1 13 8 Q19 1 25 10";

export function SunriseScene() {
  return (
    <>
      <div className="vws-layer vws-sr-sky-night" aria-hidden="true" />
      <div className="vws-layer vws-sr-sky-dawn" aria-hidden="true" />
      <div className="vws-layer vws-sr-sky-day" aria-hidden="true" />

      <div className="vws-sr-px vws-sr-px-stars" aria-hidden="true">
        <div className="vws-layer vws-sr-stars">
          {STARS.map((star) => (
            <span
              key={star.id}
              className={`vws-sr-star vws-sr-tw${star.v}`}
              style={{ left: `${star.x}%`, top: `${star.y}%`, width: star.r, height: star.r }}
            />
          ))}
        </div>
      </div>

      <div className="vws-layer vws-sr-horizon" aria-hidden="true" />

      <div className="vws-sr-px vws-sr-px-sun" aria-hidden="true">
        <div className="vws-sr-sun-track">
          <div className="vws-sr-sun-anchor">
            <div className="vws-sr-halo-in">
              <div className="vws-sr-halo" />
            </div>
            <div className="vws-sr-rays-in">
              <div className="vws-sr-rays" />
            </div>
            <div className="vws-sr-sun">
              <div className="vws-sr-sun-warm" />
            </div>
          </div>
        </div>
      </div>

      <div className="vws-sr-px vws-sr-px-clouds" aria-hidden="true">
        <div className="vws-layer vws-sr-clouds">
          <svg className="vws-sr-cloud vws-sr-cloud-a" viewBox="0 0 200 80">
            <circle cx="50" cy="52" r="22" />
            <circle cx="82" cy="40" r="30" />
            <circle cx="118" cy="46" r="24" />
            <circle cx="146" cy="56" r="16" />
            <rect x="34" y="52" width="128" height="20" rx="10" />
          </svg>
          <svg className="vws-sr-cloud vws-sr-cloud-b" viewBox="0 0 200 80">
            <circle cx="44" cy="56" r="18" />
            <circle cx="74" cy="42" r="26" />
            <circle cx="108" cy="34" r="30" />
            <circle cx="140" cy="48" r="22" />
            <circle cx="164" cy="58" r="14" />
            <rect x="30" y="54" width="146" height="18" rx="9" />
          </svg>
          <svg className="vws-sr-cloud vws-sr-cloud-c" viewBox="0 0 200 80">
            <circle cx="60" cy="54" r="20" />
            <circle cx="94" cy="42" r="28" />
            <circle cx="130" cy="52" r="20" />
            <rect x="40" y="54" width="110" height="18" rx="9" />
          </svg>
        </div>
      </div>

      <div className="vws-sr-birds" aria-hidden="true">
        <div className="vws-sr-bird-group">
          <svg className="vws-sr-bird vws-sr-b0" viewBox="0 0 26 12">
            <path d={BIRD_PATH} />
          </svg>
          <svg className="vws-sr-bird vws-sr-b1" viewBox="0 0 26 12">
            <path d={BIRD_PATH} />
          </svg>
          <svg className="vws-sr-bird vws-sr-b2" viewBox="0 0 26 12">
            <path d={BIRD_PATH} />
          </svg>
        </div>
      </div>

      <div className="vws-sr-px vws-sr-px-far" aria-hidden="true">
        <div className="vws-sr-hills">
          <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <path
              className="vws-sr-hill-far"
              d="M0 170 C160 120 300 110 460 140 C620 170 760 90 940 100 C1120 110 1260 160 1440 130 L1440 320 L0 320 Z"
            />
          </svg>
        </div>
      </div>
      <div className="vws-sr-px vws-sr-px-mid" aria-hidden="true">
        <div className="vws-sr-hills">
          <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <path
              className="vws-sr-hill-mid"
              d="M0 220 C180 170 340 190 520 210 C700 230 860 160 1040 170 C1220 180 1340 220 1440 200 L1440 320 L0 320 Z"
            />
          </svg>
        </div>
      </div>

      <div className="vws-layer vws-sr-motes" aria-hidden="true">
        {MOTES.map((mote) => (
          <span
            key={mote.id}
            className={`vws-sr-mote vws-sr-m${mote.v}`}
            style={{ left: `${mote.x}%`, top: `${mote.y}%` }}
          />
        ))}
      </div>

      <div className="vws-sr-px vws-sr-px-near" aria-hidden="true">
        <div className="vws-sr-hills">
          <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <path
              className="vws-sr-hill-near"
              d="M0 270 C200 240 380 250 600 268 C820 286 1000 238 1200 246 C1320 251 1400 262 1440 258 L1440 320 L0 320 Z"
            />
          </svg>
        </div>
      </div>
    </>
  );
}
