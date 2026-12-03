import { sessionStore } from "@renderer/domains/session";
import { NOTIFICATION_PREFERENCES_STORAGE_KEY } from "@shared/notifications/notificationConstants";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
} from "@shared/notifications/notificationPreferences";

/**
 * The session user's preferences, or the last known ones while no user is loaded.
 * api-service normalizes preferences on read and write, so its values are used as they are.
 */
export function getNotificationPreferences(): NotificationPreferences {
  const preferences = sessionStore.getState().currentUser?.notificationPreferences;
  if (!preferences) return getCachedPreferences();
  cacheNotificationPreferences(preferences);
  return preferences;
}

export function cacheNotificationPreferences(preferences: NotificationPreferences): void {
  localStorage.setItem(NOTIFICATION_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
}

function getCachedPreferences(): NotificationPreferences {
  try {
    const cached = JSON.parse(localStorage.getItem(NOTIFICATION_PREFERENCES_STORAGE_KEY) ?? "{}");
    // The cache may predate newer fields; defaults fill whatever it lacks.
    return { ...DEFAULT_NOTIFICATION_PREFERENCES, ...(cached as Partial<NotificationPreferences>) };
  } catch {
    return DEFAULT_NOTIFICATION_PREFERENCES;
  }
}
