import { sessionStore } from "@renderer/domains/session";
import { requestJson } from "@renderer/transport/rest/client";
import type { NotificationPreferences } from "@shared/notifications/notificationPreferences";
import { cacheNotificationPreferences } from "../queries/notificationPreferences";

/** Saves preferences and stores the normalized answer in the session and the local cache. */
export async function updateNotificationPreferences(
  patch: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const { preferences } = await requestJson<{ preferences: NotificationPreferences }>("/notification-preferences", {
    method: "PUT",
    body: patch,
  });

  cacheNotificationPreferences(preferences);
  const { currentUser, organizations, selectedOrganizationId, setSessionData } = sessionStore.getState();
  if (currentUser) {
    setSessionData({
      currentUser: { ...currentUser, notificationPreferences: preferences },
      organizations,
      selectedOrganizationId,
    });
  }
  return preferences;
}
