/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * Auto theme (user's request, 4 Dec 2026): light from sunrise, dark from sunset, by the real sunrise and sunset where
 * the person is: their device's location once they allow it, else their time zone's principal city. It's the default;
 * Light, Dark and the other themes stay a choice (Profile › Appearance, the profile menu, Ctrl/Cmd+K › theme).
 *
 * The choice ("mode": auto, light, dark, ...) is the profile's theme, kept in this browser too so the app applies it
 * before the profile loads. In auto, AutoThemeController sets next-themes' theme to light or dark and switches it at
 * each sunrise and sunset, without a reload.
 */

import { sunTheme } from "./sun-times";
import type { TSunTheme } from "./sun-times";
import { TIME_ZONE_COORDINATES } from "./time-zone-coordinates";

export const AUTO_THEME = "auto";

const MODE_KEY = "variance_theme_mode";
const LOCATION_KEY = "variance_theme_location";
const ASKED_KEY = "variance_theme_location_asked";
// what the page paints with before the app starts (see THEME_PREPAINT_SCRIPT)
const PREPAINT_KEY = "variance_theme_prepaint";
// the event that tells the controller and pickers the mode or location changed (in this tab)
export const THEME_MODE_EVENT = "variance-theme-mode";

export type TThemeLocation = {
  lat: number;
  lng: number;
  /** "device": the browser's location; "office": the office for the time zone; "time_zone": the zone's principal city */
  source: "device" | "office" | "time_zone";
  /** the time zone, for "office" and "time_zone" */
  zone?: string;
  /** the office's city, for "office" */
  city?: string;
  /** when the device location was read (ms) */
  updatedAt?: number;
};

const read = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // private mode or storage full: the theme still applies for this visit
  }
};

const announce = () => window.dispatchEvent(new Event(THEME_MODE_EVENT));

/** The person's choice: "auto" (the default), "light", "dark", "system", ... */
export const getThemeMode = (): string => (typeof window === "undefined" ? AUTO_THEME : read(MODE_KEY) || AUTO_THEME);

export const setThemeMode = (mode: string) => {
  write(MODE_KEY, mode || AUTO_THEME);
  announce();
};

const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};

/**
 * The office for a time zone: in India (one time zone from Gujarat to Assam) the zone's reference city, Kolkata, sees
 * the sun set about an hour before the office in Ahmedabad, so people who don't share their location go by the office
 * (user's decision, 4 Dec 2026). Browsers report the zone as Asia/Kolkata or the older Asia/Calcutta.
 */
const OFFICE_LOCATIONS: Record<string, { lat: number; lng: number; city: string }> = {
  "Asia/Kolkata": { lat: 23.02, lng: 72.57, city: "Ahmedabad" },
  "Asia/Calcutta": { lat: 23.02, lng: 72.57, city: "Ahmedabad" },
};

/**
 * Where the sun times are worked out: the device's location if allowed, else the office for the time zone, else the
 * time zone's principal city; null if unknown.
 */
export const getThemeLocation = (): TThemeLocation | null => {
  const saved = read(LOCATION_KEY);
  if (saved) {
    try {
      const location = JSON.parse(saved) as TThemeLocation;
      if (Number.isFinite(location.lat) && Number.isFinite(location.lng)) return location;
    } catch {
      // ignore a damaged value
    }
  }
  const zone = browserTimeZone();
  const office = zone ? OFFICE_LOCATIONS[zone] : undefined;
  if (office) return { lat: office.lat, lng: office.lng, source: "office", zone, city: office.city };
  const coordinates = zone ? TIME_ZONE_COORDINATES[zone] : undefined;
  return coordinates ? { lat: coordinates[0], lng: coordinates[1], source: "time_zone", zone } : null;
};

const saveDeviceLocation = (position: GeolocationPosition) => {
  write(
    LOCATION_KEY,
    JSON.stringify({
      // to about a kilometre: enough for the sun, and no more precise than needed
      lat: Math.round(position.coords.latitude * 100) / 100,
      lng: Math.round(position.coords.longitude * 100) / 100,
      source: "device",
      updatedAt: Date.now(),
    } satisfies TThemeLocation)
  );
  announce();
};

const DEVICE_LOCATION_MAX_AGE = 12 * 60 * 60 * 1000;

/**
 * Asks the browser for the device's location (it shows its permission prompt the first time). Resolves true when
 * it's saved, false when refused or unavailable.
 */
export const requestDeviceLocation = () =>
  new Promise<boolean>((resolve) => {
    write(ASKED_KEY, "1");
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(false);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        saveDeviceLocation(position);
        resolve(true);
      },
      () => resolve(false),
      { enableHighAccuracy: false, maximumAge: DEVICE_LOCATION_MAX_AGE, timeout: 20_000 }
    );
  });

/**
 * For a signed-in person in auto: the device's location, kept fresh. Allowed before: read again quietly when it's
 * older than 12 hours (they may travel). Never asked: asked once. Refused: the time zone is used, and Profile ›
 * Appearance offers to try again.
 */
export const refreshDeviceLocation = async () => {
  if (typeof navigator === "undefined" || !navigator.geolocation) return;
  let state: PermissionState | "unknown" = "unknown";
  try {
    state = (await navigator.permissions.query({ name: "geolocation" })).state;
  } catch {
    // browsers without the Permissions API: ask once, as for "prompt"
  }
  if (state === "denied") return;
  const saved = getThemeLocation();
  const fresh = saved?.source === "device" && Date.now() - (saved.updatedAt ?? 0) < DEVICE_LOCATION_MAX_AGE;
  if (state === "granted" && !fresh) await requestDeviceLocation();
  else if (state !== "granted" && !read(ASKED_KEY)) await requestDeviceLocation();
};

/** The theme auto mode shows now, and when it changes; null when the location isn't known. */
export const autoThemeNow = (now = new Date()): (TSunTheme & { location: TThemeLocation }) | null => {
  const location = getThemeLocation();
  if (!location) return null;
  const result = sunTheme(now, location.lat, location.lng);
  // for the next page load: paint the right theme before the app starts
  write(
    PREPAINT_KEY,
    JSON.stringify({
      theme: result.theme,
      changeAt: result.nextChangeAt.valueOf(),
      next: result.theme === "light" ? "dark" : "light",
    })
  );
  return { ...result, location };
};

/**
 * Runs in the page's <head>, before next-themes reads its stored theme: in auto, the theme for this moment by the
 * last worked-out sunrise or sunset, so a page opened after sunset paints dark at once. AutoThemeController then
 * works it out exactly.
 */
export const THEME_PREPAINT_SCRIPT = `(function(){try{
var mode=localStorage.getItem("${MODE_KEY}")||"${AUTO_THEME}";if(mode!=="${AUTO_THEME}")return;
var p=JSON.parse(localStorage.getItem("${PREPAINT_KEY}")||"null");if(!p)return;
var now=Date.now(),theme=p.theme;
if(now>=p.changeAt){if(now-p.changeAt>12*3600*1000)return;theme=p.next;}
localStorage.setItem("theme",theme);
}catch(e){}})();`;
