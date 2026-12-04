import { describe, expect, it } from "vitest";
import { notificationPreference } from "./notificationPreference";

const defaults = {
  enabled: true,
  osEnabled: true,
  soundEnabled: true,
  volume: 1,
  enabledEventTypes: ["run-finished", "run-failed", "pending-question"],
  eventSounds: { "run-finished": "chime", "run-failed": "alert", "pending-question": "ping" },
};

describe("notificationPreference", () => {
  it("has everything on by default", () => {
    expect(notificationPreference.parse(undefined)).toEqual(defaults);
  });

  it("keeps stored values, events that are all off included, and replaces invalid ones", () => {
    expect(
      notificationPreference.parse({
        enabled: false,
        volume: 4,
        enabledEventTypes: [],
        eventSounds: { "run-failed": "zip", "run-finished": "gone" },
      }),
    ).toEqual({
      ...defaults,
      enabled: false,
      enabledEventTypes: [],
      eventSounds: { ...defaults.eventSounds, "run-failed": "zip" },
    });
  });
});
