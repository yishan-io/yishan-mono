import { describe, expect, it } from "vitest";
import {
  CURRENT_NOTIFICATION_PREFERENCES_SCHEMA_VERSION,
  normalizeNotificationPreferences,
} from "./notification-preferences";
import { mergeUserPreferences } from "./user-preferences";

describe("normalizeNotificationPreferences", () => {
  it("enables newly added notification events for existing preference snapshots", () => {
    const preferences = normalizeNotificationPreferences({
      enabled: true,
      osEnabled: true,
      soundEnabled: true,
      volume: 0.7,
      focusOnClick: true,
      enabledEventTypes: ["run-finished", "run-failed"],
      eventSounds: {
        "run-finished": "chime",
        "run-failed": "alert",
      },
    });

    expect(preferences.enabledEventTypes).toContain("pending-question");
    expect(preferences.eventSounds["pending-question"]).toBe("ping");
    expect(preferences.schemaVersion).toBe(CURRENT_NOTIFICATION_PREFERENCES_SCHEMA_VERSION);
  });

  it("keeps event types the user turned off", () => {
    const saved = mergeUserPreferences({}, { notificationPreferences: { enabledEventTypes: ["run-failed"] } });
    expect(saved.notificationPreferences.enabledEventTypes).toEqual(["run-failed"]);

    const reloaded = mergeUserPreferences(saved, { notificationPreferences: { volume: 0.5 } });
    expect(reloaded.notificationPreferences.enabledEventTypes).toEqual(["run-failed"]);

    const none = mergeUserPreferences(saved, { notificationPreferences: { enabledEventTypes: [] } });
    expect(none.notificationPreferences.enabledEventTypes).toEqual([]);
  });
});
