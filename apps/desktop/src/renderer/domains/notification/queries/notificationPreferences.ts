import { sessionStore } from "@renderer/domains/session";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
} from "@shared/notifications/notificationPreferences";

type SessionState = ReturnType<typeof sessionStore.getState>;

/** The session user's preferences; api-service normalizes them. The defaults apply until the session loads. */
const selectPreferences = (state: SessionState): NotificationPreferences =>
  state.currentUser?.notificationPreferences ?? DEFAULT_NOTIFICATION_PREFERENCES;

export function getNotificationPreferences(): NotificationPreferences {
  return selectPreferences(sessionStore.getState());
}

export function useNotificationPreferences(): NotificationPreferences {
  return sessionStore(selectPreferences);
}
