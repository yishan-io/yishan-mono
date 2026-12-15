import { type Preference, toFields } from "@renderer/domains/preferences";
import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationEventType,
  type NotificationSoundId,
} from "@shared/notifications/notificationTypes";

type NotificationSettings = {
  enabled: boolean;
  enabledEventTypes: NotificationEventType[];
};

/** The sound each kind of event plays with its notification. */
export const EVENT_SOUNDS: Record<NotificationEventType, NotificationSoundId> = {
  "run-finished": "chime",
  "run-failed": "alert",
  "pending-question": "ping",
  "pull-request": "pop",
};

/**
 * Event types added after settings could be saved. Settings saved before one existed have no sound for it
 * in the `eventSounds` that earlier versions stored; it starts on there, as for everyone else.
 */
const ADDED_EVENT_TYPES: NotificationEventType[] = ["pull-request"];

/**
 * Which events notify the user. Fields earlier versions stored (OS notifications, sound, volume and the sound
 * of each event) are ignored: a notification always shows and plays its event's sound at full volume.
 */
export const notificationPreference: Preference<NotificationSettings> = {
  key: "notification.settings",
  parse: (stored) => {
    const { enabled, enabledEventTypes, eventSounds } = toFields(stored);
    const sounds = toFields(eventSounds);
    return {
      enabled: enabled !== false,
      enabledEventTypes: NOTIFICATION_EVENT_TYPES.filter(
        (type) =>
          !Array.isArray(enabledEventTypes) ||
          enabledEventTypes.includes(type) ||
          (ADDED_EVENT_TYPES.includes(type) && !(type in sounds)),
      ),
    };
  },
};
