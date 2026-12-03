import { sessionStore } from "@renderer/domains/session";
import { requestJson } from "@renderer/transport/rest/client";
import type { NotificationPreferences } from "@shared/notifications/notificationPreferences";

/** Saves the changed preferences and stores the normalized answer in the session. */
export async function updateNotificationPreferences(patch: Partial<NotificationPreferences>): Promise<void> {
  const { preferences } = await requestJson<{ preferences: NotificationPreferences }>("/notification-preferences", {
    method: "PUT",
    body: patch,
  });

  const { currentUser, organizations, selectedOrganizationId, setSessionData } = sessionStore.getState();
  if (currentUser) {
    setSessionData({
      currentUser: { ...currentUser, notificationPreferences: preferences },
      organizations,
      selectedOrganizationId,
    });
  }
}
