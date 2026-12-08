export { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from "@yishan-io/core/daemon";

export const NOTIFICATION_SOUND_IDS = ["chime", "ping", "pop", "zip", "alert"] as const;
export type NotificationSoundId = (typeof NOTIFICATION_SOUND_IDS)[number];
