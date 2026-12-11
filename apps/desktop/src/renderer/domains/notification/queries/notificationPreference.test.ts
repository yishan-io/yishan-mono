import { describe, expect, it } from "vitest";
import { notificationPreference } from "./notificationPreference";

const defaults = {
  enabled: true,
  osEnabled: true,
  soundEnabled: true,
  volume: 1,
  enabledEventTypes: ["run-finished", "run-failed", "pending-question", "pull-request", "automation"],
  eventSounds: {
    "run-finished": "chime",
    "run-failed": "alert",
    "pending-question": "ping",
    "pull-request": "pop",
    automation: "zip",
  },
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
        eventSounds: { "run-failed": "zip", "run-finished": "gone", "pull-request": "pop", automation: "zip" },
      }),
    ).toEqual({
      ...defaults,
      enabled: false,
      enabledEventTypes: [],
      eventSounds: { ...defaults.eventSounds, "run-failed": "zip" },
    });
  });

  it("turns on event types added since the settings were saved", () => {
    const saved = { enabledEventTypes: ["run-failed"], eventSounds: { "run-failed": "zip" } };
    expect(notificationPreference.parse(saved).enabledEventTypes).toEqual(["run-failed", "pull-request", "automation"]);
  });
});
