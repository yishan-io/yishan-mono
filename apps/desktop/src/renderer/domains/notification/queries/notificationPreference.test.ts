import { describe, expect, it } from "vitest";
import { notificationPreference } from "./notificationPreference";

const defaults = {
  enabled: true,
  enabledEventTypes: ["run-finished", "run-failed", "pending-question", "pull-request"],
};

describe("notificationPreference", () => {
  it("has everything on by default", () => {
    expect(notificationPreference.parse(undefined)).toEqual(defaults);
  });

  it("keeps stored values, events that are all off included, and drops the removed options", () => {
    expect(
      notificationPreference.parse({
        enabled: false,
        osEnabled: false,
        soundEnabled: false,
        volume: 0.2,
        enabledEventTypes: [],
        eventSounds: { "run-failed": "zip", "pull-request": "pop" },
      }),
    ).toEqual({ enabled: false, enabledEventTypes: [] });
  });

  it("turns on event types added since the settings were saved", () => {
    const saved = { enabledEventTypes: ["run-failed"], eventSounds: { "run-failed": "zip" } };
    expect(notificationPreference.parse(saved).enabledEventTypes).toEqual(["run-failed", "pull-request"]);
  });
});
