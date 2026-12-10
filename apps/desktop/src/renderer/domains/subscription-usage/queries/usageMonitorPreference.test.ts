import { describe, expect, it } from "vitest";
import { usageMonitorPreference } from "./usageMonitorPreference";

describe("usageMonitorPreference", () => {
  it("is on unless it holds isEnabled: false", () => {
    expect(usageMonitorPreference.parse(undefined)).toEqual({ isEnabled: true });
    expect(usageMonitorPreference.parse({ isEnabled: "no" })).toEqual({ isEnabled: true });
    expect(usageMonitorPreference.parse({ isEnabled: false })).toEqual({ isEnabled: false });
  });
});
