/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * The welcome screen straight after sign-in, before the app has loaded.
 *
 * When the sign-in redirect says a welcome screen is due (the short-lived `variance-welcome` cookie,
 * plane.middleware.welcome_screen on the API: "<design>|<workspace slug>"), this runs at the top of the page, before
 * anything is drawn: it deletes the cookie and adds a <style id="vws-prepaint"> to <head>. The first frame is then the
 * welcome's own night sky, already moving (stars twinkle, the horizon glows), and every loading screen (spinner,
 * dashboard) stays hidden underneath. As soon as the app's core is up, EarlyWelcomeScreen fades the welcome in over it
 * from the same sky and removes the style. A <style> in <head> is kept when React takes the page over (it resets the
 * attributes of <html> and <body>, so the mark can't live there). Without the cookie nothing changes. A safety timer
 * removes the style in case the app never gets there.
 *
 * Plain strings only: the app's root is prerendered in Node.
 */

const SKIES: Record<string, string> = {
  sunrise: "linear-gradient(180deg,#050B1F 0%,#0D1838 48%,#1D2A57 100%)",
  aurora: "radial-gradient(120% 80% at 50% 115%,#14295E 0%,#070D24 55%,#02040D 100%)",
  "golden-lake": "linear-gradient(180deg,#040918 0%,#0C1738 48%,#1C2853 80%,#0A1430 100%)",
  "city-morning": "linear-gradient(180deg,#050B22 0%,#0E1A40 55%,#1C2A58 88%,#0A1128 100%)",
};

/** The glow low on the horizon, per design: the first hint of what is coming. */
const GLOWS: Record<string, string> = {
  sunrise: "rgba(255,150,90,.34)",
  aurora: "rgba(70,140,230,.4)",
  "golden-lake": "rgba(255,140,95,.32)",
  "city-morning": "rgba(255,170,110,.3)",
};

/** A fixed field of small stars in the upper sky (the same every time). */
const starField = (seed: number, count: number): string => {
  let s = seed;
  const random = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  return Array.from({ length: count }, () => {
    const x = (2 + random() * 96).toFixed(1);
    const y = (2 + random() * 58).toFixed(1);
    const core = (0.6 + random() * 0.9).toFixed(1);
    const edge = (Number(core) + 0.6).toFixed(1);
    return `radial-gradient(circle at ${x}% ${y}%,#fff 0 ${core}px,transparent ${edge}px)`;
  }).join(",");
};

/** Two star fields twinkling out of step, and the horizon breathing ("GLOW" is filled in per design). */
const AMBIENT =
  "body::before,body::after{content:'';position:fixed;inset:0;z-index:0;pointer-events:none}" +
  `body::before{background:${starField(3, 26)};animation:vwsp-a 2.4s ease-in-out infinite alternate}` +
  `body::after{background:${starField(17, 22)},radial-gradient(ellipse 72% 40% at 50% 104%,GLOW,transparent 72%);` +
  "animation:vwsp-b 3.2s ease-in-out infinite alternate}" +
  "@keyframes vwsp-a{from{opacity:.25}to{opacity:1}}" +
  "@keyframes vwsp-b{from{opacity:1}to{opacity:.45}}" +
  "@media (prefers-reduced-motion:reduce){body::before,body::after{animation:none}}";

/** The <style> in <head> while the welcome's first frame stands in for the loading app. */
export const WELCOME_PREPAINT_ID = "vws-prepaint";

export const WELCOME_PREPAINT_SCRIPT = `(function(){try{
var m=document.cookie.match(/(?:^|;\\s*)variance-welcome=([^;]*)/);if(!m)return;
document.cookie="variance-welcome=; Max-Age=0; path=/";
var p=decodeURIComponent(m[1]).replace(/^"|"$/g,"").split("|"),d=p[0],s=p[1];
var skies=${JSON.stringify(SKIES)},glows=${JSON.stringify(GLOWS)};if(!skies[d]||!s)return;
var seg=location.pathname.split("/")[1]||"";if(seg!==""&&seg!==s)return;
var st=document.createElement("style");st.id="${WELCOME_PREPAINT_ID}";
st.textContent="html{background:"+skies[d]+" fixed!important}body{background:transparent!important}body>:not(.vws){visibility:hidden!important}"+${JSON.stringify(AMBIENT)}.replace("GLOW",glows[d]);
document.head.appendChild(st);window.__vwsPrepaint={design:d,slug:s};
setTimeout(function(){if(st.parentNode)st.parentNode.removeChild(st)},12000);
}catch(e){}})();`;

export type TWelcomePrepaint = { design: string; slug: string };

/** The design and workspace the sign-in named, while the sky painted before the app loaded is still up. */
export const readWelcomePrepaint = (): TWelcomePrepaint | null => {
  if (typeof document === "undefined" || !document.getElementById(WELCOME_PREPAINT_ID)) return null;
  return (window as unknown as { __vwsPrepaint?: TWelcomePrepaint }).__vwsPrepaint ?? null;
};

/** Hands over from the sky painted before the app loaded, now or after `afterMs` (a fade-in over it). */
export const endWelcomePrepaint = (afterMs = 0): void => {
  const remove = () => document.getElementById(WELCOME_PREPAINT_ID)?.remove();
  if (afterMs > 0) window.setTimeout(remove, afterMs);
  else remove();
};
