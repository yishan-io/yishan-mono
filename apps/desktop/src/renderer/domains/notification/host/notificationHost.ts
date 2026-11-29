import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import type {
  NotificationEventType,
  NotificationSoundId,
} from "../../../../shared/notifications/notificationPreferences";

/** Notification effects through the main process (OS notifications and sounds). */

/** Triggers one OS notification preview with current or provided preferences. */
export async function previewNotification(input: {
  eventType: NotificationEventType;
}) {
  const previewTitle =
    input.eventType === "pending-question"
      ? "Input required"
      : input.eventType === "run-failed"
        ? "Run needs attention"
        : "Run finished";
  return await getDesktopHostBridge().dispatchNotification({
    title: previewTitle,
    body: "Notification preview",
    silent: true,
  });
}

/** Plays one notification sound effect payload through main-process IPC. */
export async function playNotificationSound(input: { soundId: NotificationSoundId; volume: number }) {
  return await getDesktopHostBridge().playNotificationSound(input);
}

/** Dispatches one desktop notification effect payload through main-process IPC. */
export async function dispatchNotification(input: { title: string; body?: string; silent?: boolean }) {
  return await getDesktopHostBridge().dispatchNotification(input);
}
