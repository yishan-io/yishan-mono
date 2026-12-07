export const NOTIFICATION_EVENT_TYPES = ["run-finished", "run-failed", "pending-question", "pull-request"] as const;
export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

export const NOTIFICATION_SOUND_IDS = ["chime", "ping", "pop", "zip", "alert"] as const;
export type NotificationSoundId = (typeof NOTIFICATION_SOUND_IDS)[number];
