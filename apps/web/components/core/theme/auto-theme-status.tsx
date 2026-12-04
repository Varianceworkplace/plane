/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { setToast } from "@plane/blocks/toast";
// lib
import { THEME_MODE_EVENT, autoThemeNow, requestDeviceLocation } from "@/lib/theme/auto-theme";

const RENAMED_CITIES: Record<string, string> = {
  Calcutta: "Kolkata",
  Saigon: "Ho Chi Minh City",
  Kiev: "Kyiv",
  Rangoon: "Yangon",
  Katmandu: "Kathmandu",
  Dacca: "Dhaka",
  Godthab: "Nuuk",
};

const clock = (date?: Date) => (date ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

/**
 * Under the theme picker while Auto is chosen: what it shows now and when it changes, today's sunrise and sunset, and
 * where they're worked out for, with a way to use the device's exact location.
 */
export function AutoThemeStatus() {
  const [now, setNow] = useState(() => autoThemeNow());
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const update = () => setNow(autoThemeNow());
    window.addEventListener(THEME_MODE_EVENT, update);
    const timer = window.setInterval(update, 60_000);
    return () => {
      window.removeEventListener(THEME_MODE_EVENT, update);
      window.clearInterval(timer);
    };
  }, []);

  if (!now) {
    return (
      <p className="text-body-xs-regular text-tertiary">
        Auto needs to know roughly where you are to work out sunrise and sunset.{" "}
        <button
          type="button"
          className="text-accent-primary hover:underline"
          onClick={() => void requestDeviceLocation()}
        >
          Use my location
        </button>
      </p>
    );
  }

  const useDevice = async () => {
    setAsking(true);
    const allowed = await requestDeviceLocation();
    setAsking(false);
    if (!allowed)
      setToast({
        type: "error",
        title: "Location not available",
        message:
          "Your browser didn't share your location. Allow location for this site in the browser's address bar, then try again. Until then Auto uses your time zone.",
      });
  };

  const changeTo = now.theme === "light" ? "dark" : "light";
  const changeWhen =
    now.theme === "light" ? `at sunset, ${clock(now.nextChangeAt)}` : `at sunrise, ${clock(now.nextChangeAt)}`;
  // the city's name today, for zones browsers still report by an older one (Asia/Calcutta)
  const city = now.location.zone?.split("/").pop()?.replace(/_/g, " ");
  const zoneCity = city ? (RENAMED_CITIES[city] ?? city) : undefined;

  return (
    <div className="flex flex-col gap-1.5 rounded-md border-[0.5px] border-subtle bg-layer-1 px-3 py-2.5 text-body-xs-regular text-secondary">
      <p>
        <span className="font-medium text-primary">{now.theme === "light" ? "Light" : "Dark"} now</span>, switches to{" "}
        {changeTo} {changeWhen}.
        {now.sunrise && now.sunset && (
          <span className="text-tertiary">
            {" "}
            Today: sunrise {clock(now.sunrise)}, sunset {clock(now.sunset)}.
          </span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-tertiary">
          {now.location.source === "device"
            ? "Worked out for your device's location."
            : now.location.source === "office"
              ? `Worked out for the office in ${now.location.city}, as your location isn't shared.`
              : `Worked out for ${zoneCity ?? "your time zone"} (your time zone's city), as your location isn't shared.`}
        </span>
        <Button
          stretch="auto"
          variant="secondary"
          size="sm"
          label={now.location.source === "device" ? "Update my location" : "Use my exact location"}
          loading={asking}
          onClick={() => void useDevice()}
        />
      </div>
    </div>
  );
}
