/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { getGreetingPeriod } from "./greeting";

const at = (hour: number, minute = 0) => new Date(2026, 10, 30, hour, minute);

describe("getGreetingPeriod", () => {
  it("splits the day like Home's greeting", () => {
    expect(getGreetingPeriod(at(0))).toBe("morning");
    expect(getGreetingPeriod(at(11, 59))).toBe("morning");
    expect(getGreetingPeriod(at(12))).toBe("afternoon");
    expect(getGreetingPeriod(at(17, 59))).toBe("afternoon");
    expect(getGreetingPeriod(at(18))).toBe("evening");
    expect(getGreetingPeriod(at(23, 59))).toBe("evening");
  });
});
