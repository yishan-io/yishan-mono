// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "../../../domains/session/sessionTypes";
import { getNotificationPreferences } from "../queries/notificationPreferences";
import { updateNotificationPreferences } from "./notificationMutations";

const mocks = vi.hoisted(() => ({
  requestJson: vi.fn(),
  setSessionData: vi.fn(),
  sessionState: {
    currentUser: {
      id: "user-1",
      email: "user@example.com",
      name: "User",
      avatarUrl: null,
      notificationPreferences: {
        schemaVersion: 1,
        enabled: true,
        osEnabled: true,
        soundEnabled: false,
        volume: 0.7,
        focusOnClick: true,
        enabledEventTypes: ["run-finished", "run-failed"],
        eventSounds: {
          "run-finished": "ping",
          "run-failed": "alert",
          "pending-question": "ping",
        },
      },
    } as SessionUser,
    organizations: [{ id: "org-1", name: "Org" }],
    selectedOrganizationId: "org-1",
  },
}));

vi.mock("@renderer/transport/rest/client", () => ({
  requestJson: (...args: unknown[]) => mocks.requestJson(...args),
}));

vi.mock("../../../domains/session/state/sessionStore", () => ({
  sessionStore: {
    getState: () => ({
      ...mocks.sessionState,
      setSessionData: mocks.setSessionData,
    }),
  },
}));

describe("notification preferences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("uses the session user's preferences as they are and caches them", () => {
    const preferences = getNotificationPreferences();

    expect(preferences).toBe(mocks.sessionState.currentUser.notificationPreferences);
    expect(mocks.requestJson).not.toHaveBeenCalled();
    const cached = JSON.parse(window.localStorage.getItem("notifications.preferences.v1") ?? "{}");
    expect(cached.soundEnabled).toBe(false);
  });

  it("falls back to the local cache with defaults for missing fields", () => {
    const sessionUser = mocks.sessionState.currentUser;
    mocks.sessionState.currentUser = { ...sessionUser, notificationPreferences: undefined };
    window.localStorage.setItem("notifications.preferences.v1", JSON.stringify({ soundEnabled: false, volume: 0.5 }));

    try {
      const preferences = getNotificationPreferences();

      expect(preferences.soundEnabled).toBe(false);
      expect(preferences.volume).toBe(0.5);
      expect(preferences.enabledEventTypes).toContain("pending-question");
    } finally {
      mocks.sessionState.currentUser = sessionUser;
    }
  });

  it("updates preferences through api-service and refreshes the cache and session", async () => {
    const saved = { ...mocks.sessionState.currentUser.notificationPreferences, soundEnabled: true, volume: 0.9 };
    mocks.requestJson.mockResolvedValueOnce({ preferences: saved });

    const updated = await updateNotificationPreferences({ soundEnabled: true, volume: 0.9 });

    expect(updated).toBe(saved);
    expect(mocks.requestJson).toHaveBeenCalledWith("/notification-preferences", {
      method: "PUT",
      body: { soundEnabled: true, volume: 0.9 },
    });
    const cached = JSON.parse(window.localStorage.getItem("notifications.preferences.v1") ?? "{}");
    expect(cached.volume).toBe(0.9);
    expect(mocks.setSessionData).toHaveBeenCalledTimes(1);
  });
});
