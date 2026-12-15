import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import type { NotificationEventType } from "@shared/notifications/notificationTypes";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { EVENT_SOUNDS } from "../../queries/notificationPreference";

const STATUS_SHOWN_MS = 2500;

export type PreviewStatus = "inProgress" | "success" | "failed" | null;

const PREVIEW_TITLE_KEYS: Record<NotificationEventType, string> = {
  "run-finished": "org.settings.notifications.preview.runFinished",
  "run-failed": "org.settings.notifications.preview.runFailed",
  "pending-question": "org.settings.notifications.preview.pendingQuestion",
  "pull-request": "org.settings.notifications.preview.pullRequest",
};

/** Previews of an event's notification and its sound; only the latest one's status is kept. */
export function usePreviews() {
  const { t } = useTranslation();
  const [errorKey, setErrorKey] = useState<"previewFailed" | null>(null);
  const [preview, setPreview] = useState<{ eventType: NotificationEventType; status: PreviewStatus } | null>(null);
  const setPreviewStatus = (eventType: NotificationEventType, status: PreviewStatus) =>
    setPreview({ eventType, status });

  useEffect(() => {
    if (!preview || preview.status === "inProgress") return;
    const timeoutId = window.setTimeout(() => setPreview(null), STATUS_SHOWN_MS);
    return () => window.clearTimeout(timeoutId);
  }, [preview]);

  const previewNotification = async (eventType: NotificationEventType) => {
    setPreviewStatus(eventType, "inProgress");
    setErrorKey(null);
    try {
      const { notifications } = getDesktopHostBridge();
      const { sent } = await notifications.show({
        title: t(PREVIEW_TITLE_KEYS[eventType]),
        body: t("org.settings.notifications.preview.body"),
        silent: true,
      });
      await notifications.playSound({ soundId: EVENT_SOUNDS[eventType], volume: 1 });
      setPreviewStatus(eventType, sent ? "success" : "failed");
    } catch (error) {
      console.error("Failed to preview notification", error);
      setPreviewStatus(eventType, "failed");
      setErrorKey("previewFailed");
    }
  };

  const statusOf = (eventType: NotificationEventType): PreviewStatus =>
    preview?.eventType === eventType ? preview.status : null;

  return { errorKey, statusOf, previewNotification };
}
