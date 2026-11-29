// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "../../../domains/session/sessionTypes";
import { dispatchNotification, playNotificationSound, previewNotification } from "../host/notificationHost";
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

vi.mock("../../../api/restClient", () => ({
  requestJson: (...args: unknown[]) => mocks.requestJson(...args),
}));

vi.mock("@renderer/platform/hostBridge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/platform/hostBridge")>();
  return {
    ...actual,
    getDesktopHostBridge: vi.fn(() => ({
      dispatchNotification: mocks.dispatchNotification,
      playNotificationSound: mocks.playNotificationSoundBridge,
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

describe("notificationCommands", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("loads preferences from current session user and caches them locally", async () => {
    window.localStorage.clear();

    const preferences = await getNotificationPreferences();
    expect(preferences.soundEnabled).toBe(false);
    expect(preferences.enabledEventTypes).toContain("pending-question");
    expect(mocks.requestJson).toHaveBeenCalledWith("/notification-preferences", {
      method: "PUT",
      body: expect.objectContaining({
        schemaVersion: 2,
        enabledEventTypes: ["run-finished", "run-failed", "pending-question"],
      }),
    });

    const cached = JSON.parse(window.localStorage.getItem("notifications.preferences.v1") ?? "{}");
    expect(cached.soundEnabled).toBe(false);
  });

  it("uses local cache when session user has no preferences", async () => {
    mocks.sessionState.currentUser = {
      ...mocks.sessionState.currentUser,
      notificationPreferences: undefined,
    } as typeof mocks.sessionState.currentUser;
    window.localStorage.setItem(
      "notifications.preferences.v1",
      JSON.stringify({
        enabled: true,
        osEnabled: true,
        soundEnabled: false,
        volume: 0.5,
        focusOnClick: true,
        enabledEventTypes: ["run-finished", "run-failed"],
        eventSounds: {
          "run-finished": "chime",
          "run-failed": "alert",
          "pending-question": "ping",
        },
      }),
    );

    const preferences = await getNotificationPreferences();
    expect(preferences.soundEnabled).toBe(false);
    expect(preferences.enabledEventTypes).toContain("pending-question");

    mocks.sessionState.currentUser = {
      ...mocks.sessionState.currentUser,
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
    };
  });

  it("updates preferences through api-service and refreshes cache", async () => {
    window.localStorage.clear();
    mocks.requestJson.mockResolvedValueOnce({
      preferences: {
        enabled: true,
        osEnabled: true,
        soundEnabled: true,
        volume: 0.9,
        focusOnClick: true,
        enabledEventTypes: ["run-finished", "run-failed"],
        eventSounds: {
          "run-finished": "zip",
          "run-failed": "alert",
          "pending-question": "ping",
        },
      },
    });

    const updated = await updateNotificationPreferences({ soundEnabled: true, volume: 0.9 });
    expect(updated.volume).toBe(0.9);
    expect(updated.enabledEventTypes).toContain("pending-question");
    expect(mocks.requestJson).toHaveBeenCalledWith("/notification-preferences", {
      method: "PUT",
      body: { soundEnabled: true, volume: 0.9 },
    });

    const cached = JSON.parse(window.localStorage.getItem("notifications.preferences.v1") ?? "{}");
    expect(cached.volume).toBe(0.9);
    expect(mocks.setSessionData).toHaveBeenCalledTimes(1);
  });

  it("forwards notification requests to notification service", async () => {
    await previewNotification({ eventType: "run-finished" });
    await previewNotification({ eventType: "pending-question" });
    await playNotificationSound({ soundId: "chime", volume: 0.9 });
    await dispatchNotification({ title: "Run completed", body: "Done", silent: true });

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
    expect(mocks.dispatchNotification).toHaveBeenCalledWith({ title: "Run completed", body: "Done", silent: true });
    expect(mocks.playNotificationSoundBridge).toHaveBeenCalledWith({ soundId: "chime", volume: 0.9 });
  });
});
