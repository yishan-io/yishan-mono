import { sessionStore } from "@renderer/domains/session";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "@shared/notifications/notificationPreferences";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getNotificationPreferences } from "../queries/notificationPreferences";
import { updateNotificationPreferences } from "./notificationMutations";

const requestJson = vi.hoisted(() => vi.fn());
vi.mock("@renderer/transport/rest/client", () => ({ requestJson }));

const initial = sessionStore.getState();
const user = { id: "user-1", email: "user@example.com", name: "User", avatarUrl: null };

afterEach(() => sessionStore.setState(initial, true));

describe("notification preferences", () => {
  it("are the defaults until the session loads", () => {
    expect(getNotificationPreferences()).toBe(DEFAULT_NOTIFICATION_PREFERENCES);
  });

  it("saves only what changed and keeps the answer in the session", async () => {
    const saved = { ...DEFAULT_NOTIFICATION_PREFERENCES, volume: 0.9 };
    requestJson.mockResolvedValueOnce({ preferences: saved });
    const organizations = [{ id: "org-1", name: "Org" }];
    sessionStore.setState({ currentUser: user, organizations, selectedOrganizationId: "org-1" });

    await updateNotificationPreferences({ volume: 0.9 });

    expect(requestJson).toHaveBeenCalledWith("/notification-preferences", { method: "PUT", body: { volume: 0.9 } });
    expect(getNotificationPreferences()).toEqual(saved);
    expect(sessionStore.getState()).toMatchObject({ organizations, selectedOrganizationId: "org-1" });
  });
});
