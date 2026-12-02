import { sessionStore } from "@renderer/domains/session";
import { requestJson } from "@renderer/transport/rest/restClient";
import { NOTIFICATION_PREFERENCES_STORAGE_KEY } from "../../../../shared/notifications/notificationConstants";
import type { NotificationPreferences } from "../../../../shared/notifications/notificationPreferences";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "../../../../shared/notifications/notificationPreferences";

/**
 * Loads notification preferences from the current session user, then falls back to the local cache.
 * api-service normalizes preferences on read and write, so its values are used as they are.
 */
export async function getNotificationPreferences() {
  const currentUserPreferences = sessionStore.getState().currentUser?.notificationPreferences;
  if (currentUserPreferences) {
    cacheNotificationPreferences(currentUserPreferences);
    return currentUserPreferences;
  }

  const cachedPreferences = getCachedNotificationPreferences();
  cacheNotificationPreferences(cachedPreferences);
  return cachedPreferences;
}

/** Updates notification preferences through api-service and refreshes local cache/session state. */
export async function updateNotificationPreferences(patch: Partial<NotificationPreferences>) {
  const response = await requestJson<{ preferences: NotificationPreferences }>("/notification-preferences", {
    method: "PUT",
    body: patch,
  });
  const preferences = response.preferences;
  cacheNotificationPreferences(preferences);
  const sessionState = sessionStore.getState();
  if (sessionState.currentUser) {
    sessionState.setSessionData({
      currentUser: {
        ...sessionState.currentUser,
        notificationPreferences: preferences,
      },
      organizations: sessionState.organizations,
      selectedOrganizationId: sessionState.selectedOrganizationId,
    });
  }
  return preferences;
}

/** Resolves one storage target for notification preferences when browser storage is available. */
function resolveNotificationPreferencesStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage;
}

function getCachedNotificationPreferences(): NotificationPreferences {
  const storage = resolveNotificationPreferencesStorage();
  if (!storage) {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }

  const serialized = storage.getItem(NOTIFICATION_PREFERENCES_STORAGE_KEY);
  if (!serialized) {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }

  try {
    // The cache may predate newer fields; defaults fill whatever it lacks.
    return { ...DEFAULT_NOTIFICATION_PREFERENCES, ...(JSON.parse(serialized) as Partial<NotificationPreferences>) };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
}

function cacheNotificationPreferences(preferences: NotificationPreferences): void {
  const storage = resolveNotificationPreferencesStorage();
  storage?.setItem(NOTIFICATION_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
}
