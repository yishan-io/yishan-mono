// @vitest-environment jsdom

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "../../../domains/session/sessionTypes";
import { previewNotification } from "../host/notificationHost";
import { getNotificationPreferences, updateNotificationPreferences } from "./notificationCommands";

const mocks = vi.hoisted(() => ({
  dispatchNotification: vi.fn(),
  playNotificationSoundBridge: vi.fn(),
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

vi.mock("@renderer/transport/rest/restClient", () => ({
  requestJson: (...args: unknown[]) => mocks.requestJson(...args),
}));

vi.mock("@renderer/transport/host/hostBridge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/transport/host/hostBridge")>();
  return {
    ...actual,
    getDesktopHostBridge: vi.fn(() => ({
      notifications: {
        show: mocks.dispatchNotification,
        playSound: mocks.playNotificationSoundBridge,
      },
    })),
    subscribeDesktopRpcEvent: vi.fn(() => vi.fn()),
    subscribeDaemonConnectionStatus: vi.fn(() => vi.fn()),
  };
});

vi.mock("../../../domains/session/state/sessionStore", () => ({
  sessionStore: {
    getState: () => ({
      ...mocks.sessionState,
      setSessionData: mocks.setSessionData,
    }),
  },
}));

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});

describe("notificationCommands", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("uses the session user's preferences as they are and caches them", async () => {
    const preferences = await getNotificationPreferences();

    expect(preferences).toBe(mocks.sessionState.currentUser.notificationPreferences);
    expect(mocks.requestJson).not.toHaveBeenCalled();
    const cached = JSON.parse(window.localStorage.getItem("notifications.preferences.v1") ?? "{}");
    expect(cached.soundEnabled).toBe(false);
  });

  it("falls back to the local cache with defaults for missing fields", async () => {
    const sessionUser = mocks.sessionState.currentUser;
    mocks.sessionState.currentUser = { ...sessionUser, notificationPreferences: undefined };
    window.localStorage.setItem("notifications.preferences.v1", JSON.stringify({ soundEnabled: false, volume: 0.5 }));

    try {
      const preferences = await getNotificationPreferences();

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

  it("previews a notification with the title of its event type", async () => {
    await previewNotification({ eventType: "run-finished" });
    await previewNotification({ eventType: "pending-question" });

    expect(mocks.dispatchNotification).toHaveBeenCalledWith({
      title: "Run finished",
      body: "Notification preview",
      silent: true,
    });
    expect(mocks.dispatchNotification).toHaveBeenCalledWith({
      title: "Input required",
      body: "Notification preview",
      silent: true,
    });
  });
});
