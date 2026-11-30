import type { NotificationSoundId } from "../../notifications/notificationPreferences";

export type DispatchNotificationInput = {
  title: string;
  body?: string;
  silent?: boolean;
};

export type PlayNotificationSoundInput = {
  soundId: NotificationSoundId;
  volume: number;
};

export type NotificationDispatchResult =
  | { sent: true; notificationId?: string }
  | { sent: false; reason: "notifications-disabled" | "event-disabled" };

export type NotificationSoundPreviewResult =
  | { played: true }
  | { played: false; reason: "sound-disabled" | "volume-muted" | "sound-player-unavailable" };
