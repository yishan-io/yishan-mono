import type { NotificationEventType } from "@shared/notifications/notificationPreferences";

export type NotificationSettingId =
  | "enabled"
  | "os-enabled"
  | "focus-on-click"
  | "sound-enabled"
  | "volume"
  | `sound-${NotificationEventType}`
  | `event-${NotificationEventType}`;

type NotificationSetting = { id: NotificationSettingId; labelKey: string; keywordKeys: string[] };

export const EVENTS: { type: NotificationEventType; labelKey: string }[] = [
  { type: "run-finished", labelKey: "org.settings.notifications.events.runFinished" },
  { type: "run-failed", labelKey: "org.settings.notifications.events.runFailed" },
  { type: "pending-question", labelKey: "org.settings.notifications.events.pendingQuestion" },
];

/** Every notification setting the settings search finds. */
export const NOTIFICATION_SETTINGS: NotificationSetting[] = [
  setting("enabled", "enabled", "enabled"),
  setting("os-enabled", "osEnabled", "osEnabled"),
  setting("focus-on-click", "focusOnClick", "focusOnClick"),
  setting("sound-enabled", "soundEnabled", "soundEnabled"),
  setting("volume", "volume", "volume"),
  setting("sound-run-finished", "events.runFinished", "soundRunFinished"),
  setting("sound-run-failed", "events.runFailed", "soundRunFailed"),
  setting("sound-pending-question", "events.pendingQuestion", "soundPendingQuestion"),
  setting("event-run-finished", "events.runFinished", "eventRunFinished"),
  setting("event-run-failed", "events.runFailed", "eventRunFailed"),
  setting("event-pending-question", "events.pendingQuestion", "eventPendingQuestion"),
];

export function isNotificationSettingId(value: string | null | undefined): value is NotificationSettingId {
  return NOTIFICATION_SETTINGS.some(({ id }) => id === value);
}

function setting(id: NotificationSettingId, label: string, keywords: string): NotificationSetting {
  return {
    id,
    labelKey: `org.settings.notifications.${label}`,
    keywordKeys: [`org.settings.notifications.searchKeywords.${keywords}`],
  };
}
