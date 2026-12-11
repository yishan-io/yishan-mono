import { type Preference, toFields } from "@renderer/domains/preferences";
import {
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_SOUND_IDS,
  type NotificationEventType,
  type NotificationSoundId,
} from "@shared/notifications/notificationTypes";

type NotificationSettings = {
  enabled: boolean;
  osEnabled: boolean;
  soundEnabled: boolean;
  /** From 0 to 1. */
  volume: number;
  enabledEventTypes: NotificationEventType[];
  eventSounds: Record<NotificationEventType, NotificationSoundId>;
};

const DEFAULT_SOUNDS = {
  "run-finished": "chime",
  "run-failed": "alert",
  "pending-question": "ping",
  "pull-request": "pop",
  automation: "zip",
} as const;

/**
 * Event types added after settings could be saved. Settings saved before one existed have no sound for it
 * yet; it starts on there, as for everyone else.
 */
const ADDED_EVENT_TYPES: NotificationEventType[] = ["pull-request", "automation"];

/** Which events notify the user, and how. */
export const notificationPreference: Preference<NotificationSettings> = {
  key: "notification.settings",
  parse: (stored) => {
    const { enabled, osEnabled, soundEnabled, volume, enabledEventTypes, eventSounds } = toFields(stored);
    const sounds = toFields(eventSounds);
    const soundOf = (type: NotificationEventType) =>
      NOTIFICATION_SOUND_IDS.find((id) => id === sounds[type]) ?? DEFAULT_SOUNDS[type];
    return {
      enabled: enabled !== false,
      osEnabled: osEnabled !== false,
      soundEnabled: soundEnabled !== false,
      volume: typeof volume === "number" ? Math.min(1, Math.max(0, volume)) : 1,
      enabledEventTypes: NOTIFICATION_EVENT_TYPES.filter(
        (type) =>
          !Array.isArray(enabledEventTypes) ||
          enabledEventTypes.includes(type) ||
          (ADDED_EVENT_TYPES.includes(type) && !(type in sounds)),
      ),
      eventSounds: {
        "run-finished": soundOf("run-finished"),
        "run-failed": soundOf("run-failed"),
        "pending-question": soundOf("pending-question"),
        "pull-request": soundOf("pull-request"),
        automation: soundOf("automation"),
      },
    };
  },
};
