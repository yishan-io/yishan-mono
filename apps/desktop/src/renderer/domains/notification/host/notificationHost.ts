import { i18n } from "@renderer/i18n";
import { getDesktopHostBridge } from "@renderer/transport/host/hostBridge";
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
      ? i18n.t("org.settings.notifications.preview.pendingQuestion")
      : input.eventType === "run-failed"
        ? i18n.t("org.settings.notifications.preview.runFailed")
        : i18n.t("org.settings.notifications.preview.runFinished");
  return await getDesktopHostBridge().notifications.show({
    title: previewTitle,
    body: i18n.t("org.settings.notifications.preview.body"),
    silent: true,
  });
}
