/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * The welcome screens' stylesheet. Every class starts with `vws-` (and the overlay is `.vws`), so it can be added to
 * any page without touching anything else. It is rendered as a React 19 hoisted `<style>`, once per page.
 */
export const WELCOME_SCREEN_STYLE_ID = "plane-welcome-screen";

export const WELCOME_SCREEN_CSS = `
@property --vws-sweep{syntax:'<angle>';inherits:false;initial-value:0deg}

/* ---------- the overlay ---------- */
.vws{position:fixed;inset:0;z-index:1000;overflow:hidden;container-type:size;font-family:inherit;--mx:0;--my:0;-webkit-font-smoothing:antialiased;user-select:none;outline:none}
.vws-canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.vws-layer{position:absolute;inset:0;pointer-events:none}
.vws-chrome{position:absolute;left:0;right:0;top:0;z-index:6;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:24px 32px;animation:vws-fade .8s ease-out .1s both}
.vws-brand{display:flex;align-items:center;gap:10px;font-size:16px;font-weight:600;letter-spacing:-.01em;color:#fff}
.vws-brand-tile{width:36px;height:36px;border-radius:10px;background:#fff;display:grid;place-items:center;box-shadow:0 4px 14px -6px rgba(0,0,0,.35)}
.vws-brand-tile img{width:26px;height:26px;object-fit:contain}
.vws-content{position:absolute;inset:0;z-index:4;display:flex;flex-direction:column;box-sizing:border-box;gap:20px;pointer-events:none}
.vws-chip{display:inline-flex;align-items:center;gap:10px;padding:6px 16px 6px 6px;border-radius:999px;font-size:15px;font-weight:600}
.vws-chip-logo{width:30px;height:30px;border-radius:50%;background:#fff;display:grid;place-items:center;flex:none}
.vws-chip-logo img{width:22px;height:22px;object-fit:contain}
.vws-h1{margin:0;font-weight:800;line-height:1.04;letter-spacing:-.04em;font-size:clamp(36px,5.4cqw,84px);color:#0F1E45}
.vws-word{display:inline-block;overflow:hidden;vertical-align:bottom;padding:0 .02em .1em;margin-bottom:-.1em}
.vws-word>span{display:inline-block;animation:vws-word .95s cubic-bezier(.2,.85,.2,1) both}
.vws-sub{margin:0;font-size:18px;line-height:1.5}
.vws-reveal{animation:vws-up .9s cubic-bezier(.2,.8,.2,1) both}
.vws.vws-fade-in{animation:vws-fade .45s ease-out both}
.vws.vws-leaving .vws-content{animation:vws-out-up .5s cubic-bezier(.5,0,.75,0) both}
.vws.vws-leaving{animation:vws-out .9s cubic-bezier(.6,0,.4,1) .15s both}
@keyframes vws-fade{from{opacity:0}to{opacity:1}}
@keyframes vws-fade-out{from{opacity:1}to{opacity:0}}
@keyframes vws-up{from{opacity:0;transform:translateY(16px);filter:blur(6px)}to{opacity:1;transform:none;filter:none}}
@keyframes vws-word{from{transform:translateY(112%) rotate(5deg);opacity:0}to{transform:none;opacity:1}}
@keyframes vws-ink{from{color:#fff}to{color:#0F1E45}}
@keyframes vws-spin{to{transform:rotate(360deg)}}
@keyframes vws-pulse{from{transform:scale(.94)}to{transform:scale(1.07)}}
@keyframes vws-drift{from{transform:translateX(-24px)}to{transform:translateX(36px)}}
@keyframes vws-twinkle{from{opacity:.25;transform:scale(.7)}to{opacity:1;transform:scale(1)}}
@keyframes vws-out-up{to{opacity:0;transform:translateY(-28px)}}
@keyframes vws-out{to{opacity:0;transform:scale(1.04);filter:blur(6px)}}
@container (max-width:640px){.vws-chrome{padding:16px}}

/* ---------- Sunrise ---------- */
.vws[data-design="sunrise"]{background:#050B1F}
.vws[data-design="sunrise"] .vws-brand{animation:vws-ink 1.6s ease-in-out 2.4s both}
.vws[data-design="sunrise"] .vws-content{justify-content:flex-start;align-items:center;text-align:center;padding:33cqh 24px 0}
.vws[data-design="sunrise"] .vws-h1{font-size:clamp(34px,4.8cqw,72px)}
.vws[data-design="sunrise"] .vws-brandword{color:#2D63CF}
.vws[data-design="sunrise"] .vws-chip{background:rgba(255,255,255,.62);border:1px solid rgba(255,255,255,.8);color:#0F1E45;box-shadow:0 6px 20px -8px rgba(15,30,69,.25);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.vws[data-design="sunrise"] .vws-sub{color:#33476F}
.vws-sr-sky-night{background:linear-gradient(180deg,#050B1F 0%,#0D1838 48%,#1D2A57 100%)}
.vws-sr-sky-dawn{background:linear-gradient(180deg,#1E2558 0%,#4E3A7A 32%,#B25E80 58%,#F08F5E 78%,#FFC27A 100%);animation:vws-fade 2.2s ease-in-out .3s both}
.vws-sr-sky-day{background:linear-gradient(180deg,#6CA6EE 0%,#A7CCF6 36%,#D8E9FA 58%,#FFE8C8 82%,#FFD69E 100%);animation:vws-fade 2.3s ease-in-out 1.8s both}
.vws-sr-px{position:absolute;inset:0;pointer-events:none;transition:transform 1.1s cubic-bezier(.2,.7,.2,1);will-change:transform}
.vws-sr-px-stars{transform:translate3d(calc(var(--mx) * -6px),calc(var(--my) * -4px),0)}
.vws-sr-px-sun{transform:translate3d(calc(var(--mx) * 12px),calc(var(--my) * 8px),0)}
.vws-sr-px-clouds{transform:translate3d(calc(var(--mx) * -18px),calc(var(--my) * -6px),0)}
.vws-sr-px-far{transform:translate3d(calc(var(--mx) * -10px),calc(var(--my) * -3px),0)}
.vws-sr-px-mid{transform:translate3d(calc(var(--mx) * -22px),calc(var(--my) * -5px),0)}
.vws-sr-px-near{transform:translate3d(calc(var(--mx) * -38px),calc(var(--my) * -8px),0)}
.vws-sr-stars{animation:vws-fade-out 1.8s ease-in .7s both}
.vws-sr-star{position:absolute;border-radius:50%;background:#fff;box-shadow:0 0 6px rgba(255,255,255,.85);animation:vws-twinkle 2.4s ease-in-out infinite alternate}
.vws-sr-tw1{animation-delay:-.6s}
.vws-sr-tw2{animation-delay:-1.2s}
.vws-sr-tw3{animation-delay:-1.8s}
.vws-sr-horizon{background:radial-gradient(ellipse 62% 42% at 50% 80%,rgba(255,176,96,.85),rgba(255,140,90,.32) 45%,rgba(255,140,90,0) 75%);animation:vws-sr-horizon 4.2s ease-out .3s both}
@keyframes vws-sr-horizon{0%{opacity:0}45%{opacity:1}100%{opacity:.55}}
.vws-sr-sun-track{position:absolute;inset:0;animation:vws-sr-rise 3.4s cubic-bezier(.45,.05,.25,1) .5s both}
@keyframes vws-sr-rise{from{transform:translateY(70%)}to{transform:translateY(0)}}
.vws-sr-sun-anchor{position:absolute;left:50%;top:19%;width:0;height:0}
.vws-sr-halo-in{position:absolute;left:-310px;top:-310px;width:620px;height:620px;animation:vws-fade 1.8s ease-out .4s both}
.vws-sr-halo{width:100%;height:100%;border-radius:50%;background:radial-gradient(circle,rgba(255,214,140,.62) 0%,rgba(255,190,110,.26) 36%,rgba(255,190,110,0) 68%);animation:vws-pulse 5s ease-in-out -.5s infinite alternate}
.vws-sr-rays-in{position:absolute;left:-620px;top:-620px;width:1240px;height:1240px;animation:vws-fade 2s ease-out 2.1s both}
.vws-sr-rays{width:100%;height:100%;border-radius:50%;background:repeating-conic-gradient(from 0deg,rgba(255,232,170,.26) 0deg 5deg,rgba(255,232,170,0) 5deg 15deg);-webkit-mask-image:radial-gradient(circle,#000 8%,rgba(0,0,0,.45) 30%,transparent 62%);mask-image:radial-gradient(circle,#000 8%,rgba(0,0,0,.45) 30%,transparent 62%);animation:vws-spin 90s linear infinite}
.vws-sr-sun{position:absolute;left:-84px;top:-84px;width:168px;height:168px;border-radius:50%;background:radial-gradient(circle at 50% 42%,#FFFDF2 0%,#FFEDB5 34%,#FFC870 70%,#FFAA45 100%);box-shadow:0 0 50px 14px rgba(255,200,110,.6),0 0 140px 50px rgba(255,170,80,.3)}
.vws-sr-sun-warm{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle at 50% 45%,#FFC48A 0%,#F7884A 60%,#E8603A 100%);animation:vws-fade-out 2.6s ease-in-out 1.2s both}
.vws-sr-clouds{animation:vws-fade 2s ease-out 1.6s both}
.vws-sr-cloud{position:absolute;height:auto;fill:#fff;filter:drop-shadow(0 10px 18px rgba(70,80,140,.14))}
.vws-sr-cloud-a{left:7%;top:14%;width:240px;opacity:.92;animation:vws-drift 22s ease-in-out infinite alternate}
.vws-sr-cloud-b{right:8%;top:8%;width:320px;opacity:.95;animation:vws-drift 28s ease-in-out -9s infinite alternate-reverse}
.vws-sr-cloud-c{left:60%;top:24%;width:180px;opacity:.85;animation:vws-drift 18s ease-in-out -6s infinite alternate}
.vws-sr-birds{position:absolute;inset:0;animation:vws-sr-fly 7s linear 1.9s both}
@keyframes vws-sr-fly{from{transform:translate(-14%,5%)}to{transform:translate(112%,-4%)}}
.vws-sr-bird-group{position:absolute;left:0;top:25%;width:120px;height:60px}
.vws-sr-bird{position:absolute;width:26px;height:12px;overflow:visible;fill:none;stroke:#1B2A55;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;transform-origin:50% 60%;animation:vws-sr-flap .55s ease-in-out infinite alternate}
.vws-sr-b0{left:0;top:20px}
.vws-sr-b1{left:34px;top:4px;animation-delay:-.2s}
.vws-sr-b2{left:64px;top:28px;width:20px;height:10px;animation-delay:-.35s}
@keyframes vws-sr-flap{from{transform:scaleY(1)}to{transform:scaleY(.35)}}
.vws-sr-hills{position:absolute;left:-4%;right:-4%;bottom:0;height:38%}
.vws-sr-hills svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.vws-sr-hill-far{fill:#1E2D63;animation:vws-sr-hill-far 3.2s ease-in-out 1s both}
.vws-sr-hill-mid{fill:#152251;animation:vws-sr-hill-mid 3.2s ease-in-out 1.2s both}
.vws-sr-hill-near{fill:#0B1638;animation:vws-sr-hill-near 3.2s ease-in-out 1.4s both}
@keyframes vws-sr-hill-far{from{fill:#1E2D63}to{fill:#A9C7F1}}
@keyframes vws-sr-hill-mid{from{fill:#152251}to{fill:#6F9CE6}}
@keyframes vws-sr-hill-near{from{fill:#0B1638}to{fill:#2F67CF}}
.vws-sr-motes{animation:vws-fade 2s ease-out 2.4s both}
.vws-sr-mote{position:absolute;width:5px;height:5px;border-radius:50%;background:#FFF3D1;box-shadow:0 0 10px 2px rgba(255,226,160,.8);opacity:0;animation:vws-sr-float 9s linear infinite}
.vws-sr-m0{animation-duration:8s}
.vws-sr-m1{animation-duration:11s;animation-delay:-3s}
.vws-sr-m2{animation-duration:9.5s;animation-delay:-6s}
.vws-sr-m3{animation-duration:12.5s;animation-delay:-8.5s}
@keyframes vws-sr-float{0%{transform:translate(0,0);opacity:0}15%{opacity:.9}50%{transform:translate(14px,-140px)}85%{opacity:.7}100%{transform:translate(-8px,-300px);opacity:0}}

/* ---------- Aurora ---------- */
.vws[data-design="aurora"]{background:radial-gradient(120% 80% at 50% 115%,#14295E 0%,#070D24 55%,#02040D 100%)}
.vws-au-blur{filter:blur(18px) saturate(1.25)}
.vws-au-floor{position:absolute;left:-10%;right:-10%;bottom:-34%;height:62%;background:radial-gradient(ellipse at 50% 100%,rgba(59,125,221,.42),rgba(59,125,221,0) 66%);animation:vws-fade 3s ease-out .4s both;pointer-events:none}
.vws[data-design="aurora"] .vws-content{justify-content:center;align-items:center;text-align:center;padding:72px 24px 48px}
.vws[data-design="aurora"] .vws-chip{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:#E6ECFA;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.vws[data-design="aurora"] .vws-h1{color:#F5F8FF}
.vws[data-design="aurora"] .vws-brandword{color:#FFB45C}
.vws[data-design="aurora"] .vws-sub{color:#AFBEDD}
.vws-au-logo{position:relative;width:150px;height:150px;flex:none;margin-bottom:10px;animation:vws-au-settle 1.1s cubic-bezier(.65,0,.25,1) 2.9s both}
.vws-au-logo-in{position:absolute;inset:0;animation:vws-au-in 1.2s cubic-bezier(.2,.8,.2,1) .4s both}
.vws-au-ring{position:absolute;inset:-12px;border-radius:50%;background:conic-gradient(from 0deg,rgba(59,125,221,0) 0deg,rgba(59,125,221,.95) 110deg,rgba(60,196,201,.95) 200deg,rgba(255,180,92,.95) 300deg,rgba(255,180,92,0) 360deg);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));animation:vws-spin 5s linear infinite}
.vws-au-ring-glow{filter:blur(10px);opacity:.9}
.vws-au-disc{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle at 50% 38%,#FFFFFF 0%,#EEF3FF 62%,#CFDDF7 100%);box-shadow:0 0 0 1px rgba(255,255,255,.4),0 24px 70px -18px rgba(59,125,221,.8),0 0 90px -10px rgba(120,170,255,.35)}
.vws-au-mark{position:absolute;left:50%;top:50%;width:79px;height:100px;margin:-50px 0 0 -39.5px;object-fit:contain;-webkit-mask-image:conic-gradient(from 0deg,#000 var(--vws-sweep),transparent calc(var(--vws-sweep) + .5deg));mask-image:conic-gradient(from 0deg,#000 var(--vws-sweep),transparent calc(var(--vws-sweep) + .5deg));animation:vws-au-sweep 1.5s cubic-bezier(.55,0,.3,1) .8s both,vws-au-light .7s ease-out 2.2s both}
.vws-au-bulb{position:absolute;left:49%;top:37%;width:230px;height:230px;margin:-115px 0 0 -115px;border-radius:50%;background:radial-gradient(circle,rgba(255,206,120,.95) 0%,rgba(247,147,30,.5) 18%,rgba(247,147,30,.16) 38%,rgba(247,147,30,0) 60%);pointer-events:none;animation:vws-au-flash 1.4s cubic-bezier(.2,.8,.2,1) 2.2s both,vws-au-breathe 3.2s ease-in-out 3.6s infinite alternate}
.vws-au-wave{position:absolute;inset:0;border-radius:50%;border:2px solid rgba(255,190,110,.85);animation:vws-au-wave 1.5s cubic-bezier(.2,.7,.3,1) 2.2s both;pointer-events:none}
.vws-au-wave-2{border-color:rgba(120,190,255,.7);animation-delay:2.45s}
@keyframes vws-au-in{from{opacity:0;transform:scale(.55)}to{opacity:1;transform:none}}
@keyframes vws-au-settle{from{transform:translateY(var(--vws-drop,190px)) scale(1.3)}to{transform:none}}
@keyframes vws-au-sweep{from{--vws-sweep:0deg}to{--vws-sweep:361deg}}
@keyframes vws-au-light{from{filter:grayscale(1) contrast(.7);opacity:.5}to{filter:none;opacity:1}}
@keyframes vws-au-flash{0%{opacity:0;transform:scale(.2)}28%{opacity:1;transform:scale(1.55)}100%{opacity:.75;transform:scale(1)}}
@keyframes vws-au-breathe{from{opacity:.75;transform:scale(1)}to{opacity:.45;transform:scale(.82)}}
@keyframes vws-au-wave{0%{opacity:0;transform:scale(.7)}12%{opacity:1}100%{opacity:0;transform:scale(3.4)}}

/* ---------- Golden Lake ---------- */
.vws[data-design="golden-lake"]{background:#040918}
.vws[data-design="golden-lake"] .vws-brand{animation:vws-ink 1.6s ease-in-out 2.6s both}
.vws[data-design="golden-lake"] .vws-content{justify-content:center;align-items:flex-start;padding:72px 24px 48px max(24px,7cqw)}
.vws-gl-card{width:min(580px,100%);box-sizing:border-box;padding:40px 44px 44px;border-radius:28px;background:rgba(255,255,255,.46);border:1px solid rgba(255,255,255,.7);box-shadow:0 30px 80px -30px rgba(15,30,69,.55),inset 0 1px 0 rgba(255,255,255,.8);-webkit-backdrop-filter:blur(20px) saturate(1.4);backdrop-filter:blur(20px) saturate(1.4);display:flex;flex-direction:column;align-items:flex-start;gap:20px;animation:vws-gl-card 1.1s cubic-bezier(.2,.8,.2,1) both}
.vws[data-design="golden-lake"] .vws-h1{font-size:clamp(34px,4.3cqw,66px)}
.vws[data-design="golden-lake"] .vws-brandword{color:#2D63CF}
.vws[data-design="golden-lake"] .vws-chip{background:rgba(255,255,255,.75);color:#0F1E45;box-shadow:0 4px 16px -8px rgba(15,30,69,.3)}
.vws[data-design="golden-lake"] .vws-sub{color:#2C3F66}
@keyframes vws-gl-card{from{opacity:0;transform:translateY(30px) scale(.97);filter:blur(10px)}to{opacity:1;transform:none;filter:none}}
@container (max-width:820px){.vws[data-design="golden-lake"] .vws-content{justify-content:flex-end;align-items:center;padding:72px 16px 6cqh}.vws-gl-card{padding:28px 24px 30px}}

/* ---------- City Morning ---------- */
.vws[data-design="city-morning"]{background:#050B22}
.vws[data-design="city-morning"] .vws-brand{animation:vws-ink 1.6s ease-in-out 2.2s both}
.vws[data-design="city-morning"] .vws-content{justify-content:flex-start;align-items:flex-start;text-align:left;padding:max(104px,15cqh) 24px 0 max(24px,7cqw)}
.vws[data-design="city-morning"] .vws-h1{font-size:clamp(36px,5.2cqw,80px);max-width:12ch}
.vws[data-design="city-morning"] .vws-brandword{color:#2D63CF}
.vws[data-design="city-morning"] .vws-chip{background:rgba(255,255,255,.62);border:1px solid rgba(255,255,255,.8);color:#0F1E45;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.vws[data-design="city-morning"] .vws-sub{color:#26395F}
@container (max-width:820px){.vws[data-design="city-morning"] .vws-content{align-items:center;text-align:center;padding:96px 16px 0}.vws[data-design="city-morning"] .vws-h1{max-width:none}}

/* ---------- less motion: the finished frame straight away ---------- */
@media (prefers-reduced-motion:reduce){
  .vws,.vws *,.vws *::before,.vws *::after{animation-duration:1ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important}
}

/* ---------- small previews (Settings › Welcome screen) ---------- */
.vws-thumb{display:block;width:100%;aspect-ratio:16/10;border-radius:10px;overflow:hidden;background:#E6EAF2}
.vws-thumb[data-design="sunrise"]{background:radial-gradient(circle at 50% 30%,#FFF6DE 0 8%,rgba(255,200,120,.6) 12%,transparent 30%),radial-gradient(90% 50% at 22% 112%,#2F67CF 0 60%,transparent 61%),radial-gradient(90% 46% at 82% 112%,#6F9CE6 0 62%,transparent 63%),radial-gradient(120% 42% at 50% 118%,#A9C7F1 0 66%,transparent 67%),linear-gradient(180deg,#6CA6EE,#D8E9FA 58%,#FFE8C8)}
.vws-thumb[data-design="aurora"]{background:radial-gradient(60% 50% at 30% 35%,rgba(60,196,201,.75),transparent 70%),radial-gradient(55% 45% at 70% 30%,rgba(59,125,221,.9),transparent 70%),radial-gradient(40% 30% at 55% 58%,rgba(247,147,30,.55),transparent 70%),radial-gradient(circle at 50% 62%,#fff 0 9%,transparent 10%),#050A1C}
.vws-thumb[data-design="golden-lake"]{background:radial-gradient(circle at 66% 42%,#FFF6DE 0 8%,rgba(255,200,120,.65) 12%,transparent 34%),linear-gradient(180deg,transparent 0 62%,#3D70D2 62% 70%,#1E4BAA 70% 74%,#7EA6E8 74%),linear-gradient(180deg,#4F93E8,#A6CCF5 45%,#FFDDA8 62%)}
.vws-thumb[data-design="city-morning"]{background:linear-gradient(90deg,transparent 0 8%,#4F7FDA 8% 18%,transparent 18% 22%,#86A8E6 22% 34%,#4F7FDA 34% 44%,transparent 44% 58%,#1E4BAA 58% 72%,transparent 72% 76%,#4F7FDA 76% 90%,transparent 90%) bottom/100% 46% no-repeat,radial-gradient(circle at 82% 40%,#FFF3D6 0 7%,rgba(255,200,120,.5) 11%,transparent 28%),linear-gradient(180deg,#68A8F0,#BCDBF8 55%,#FFF0D8)}
`;
