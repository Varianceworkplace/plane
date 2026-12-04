/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * Sunrise and sunset for a day and a place, from the sun's position (the standard astronomical formulas: mean
 * anomaly, ecliptic longitude, declination, equation of time; the sun's upper edge at the horizon, 0.833° below it
 * with refraction). Accurate to about a minute, which is what a theme switch needs.
 */

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2_440_588;
const J2000 = 2_451_545;
const J0 = 0.0009;
// the sun's upper edge on the horizon, light bent by the air
const SUNRISE_ALTITUDE = -0.833 * RAD;
// the earth's axial tilt
const OBLIQUITY = 23.4397 * RAD;

const toJulian = (date: Date) => date.valueOf() / DAY_MS - 0.5 + J1970;
const fromJulian = (julian: number) => new Date((julian + 0.5 - J1970) * DAY_MS);
const toDays = (date: Date) => toJulian(date) - J2000;

const solarMeanAnomaly = (days: number) => RAD * (357.5291 + 0.98560028 * days);

const eclipticLongitude = (anomaly: number) => {
  const center = RAD * (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
  const perihelion = RAD * 102.9372;
  return anomaly + center + perihelion + Math.PI;
};

const declination = (longitude: number) => Math.asin(Math.sin(OBLIQUITY) * Math.sin(longitude));

const approxTransit = (hourAngle: number, westLongitude: number, cycle: number) =>
  J0 + (hourAngle + westLongitude) / (2 * Math.PI) + cycle;

const solarTransit = (days: number, anomaly: number, longitude: number) =>
  J2000 + days + 0.0053 * Math.sin(anomaly) - 0.0069 * Math.sin(2 * longitude);

export type TSunTimes =
  | { kind: "normal"; sunrise: Date; sunset: Date }
  // far north or south: the sun doesn't set (midnight sun) or doesn't rise (polar night) that day
  | { kind: "always_up" }
  | { kind: "always_down" };

/** Sunrise and sunset on the day around `date` (pass a moment on that day, e.g. local noon) at `lat`, `lng`. */
export function getSunTimes(date: Date, lat: number, lng: number): TSunTimes {
  const westLongitude = RAD * -lng;
  const latitude = RAD * lat;
  const days = toDays(date);
  const cycle = Math.round(days - J0 - westLongitude / (2 * Math.PI));
  const transitDays = approxTransit(0, westLongitude, cycle);
  const anomaly = solarMeanAnomaly(transitDays);
  const longitude = eclipticLongitude(anomaly);
  const sunDeclination = declination(longitude);
  const noon = solarTransit(transitDays, anomaly, longitude);

  const cosHourAngle =
    (Math.sin(SUNRISE_ALTITUDE) - Math.sin(latitude) * Math.sin(sunDeclination)) /
    (Math.cos(latitude) * Math.cos(sunDeclination));
  if (cosHourAngle < -1) return { kind: "always_up" };
  if (cosHourAngle > 1) return { kind: "always_down" };

  const hourAngle = Math.acos(cosHourAngle);
  const set = solarTransit(approxTransit(hourAngle, westLongitude, cycle), anomaly, longitude);
  const rise = noon - (set - noon);
  return { kind: "normal", sunrise: fromJulian(rise), sunset: fromJulian(set) };
}

/** Local noon of the day `offset` days from `date` (the browser's own time zone). */
const localNoon = (date: Date, offset = 0) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, 12, 0, 0, 0);

/** Next local midnight after `date`. */
const nextMidnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 5);

export type TSunTheme = {
  theme: "light" | "dark";
  /** when the theme changes next */
  nextChangeAt: Date;
  /** today's sunrise and sunset, when the sun rises and sets today */
  sunrise?: Date;
  sunset?: Date;
};

/** Light between sunrise and sunset, dark otherwise, at `now` in `lat`, `lng`; and when that changes next. */
export function sunTheme(now: Date, lat: number, lng: number): TSunTheme {
  const today = getSunTimes(localNoon(now), lat, lng);
  if (today.kind === "always_up") return { theme: "light", nextChangeAt: nextMidnight(now) };
  if (today.kind === "always_down") return { theme: "dark", nextChangeAt: nextMidnight(now) };
  const { sunrise, sunset } = today;
  if (now < sunrise) return { theme: "dark", nextChangeAt: sunrise, sunrise, sunset };
  if (now < sunset) return { theme: "light", nextChangeAt: sunset, sunrise, sunset };
  const tomorrow = getSunTimes(localNoon(now, 1), lat, lng);
  return {
    theme: "dark",
    nextChangeAt: tomorrow.kind === "normal" ? tomorrow.sunrise : nextMidnight(now),
    sunrise,
    sunset,
  };
}
