import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import type { NotificationEventType, NotificationSoundId } from "@shared/notifications/notificationTypes";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

const STATUS_SHOWN_MS = 2500;

type SoundPreview = { eventType: NotificationEventType; soundId: NotificationSoundId; volume: number };
type PreviewStatus = "inProgress" | "success" | "failed" | null;

const PREVIEW_TITLE_KEYS: Record<NotificationEventType, string> = {
  "run-finished": "org.settings.notifications.preview.runFinished",
  "run-failed": "org.settings.notifications.preview.runFailed",
  "pending-question": "org.settings.notifications.preview.pendingQuestion",
  "pull-request": "org.settings.notifications.preview.pullRequest",
  automation: "org.settings.notifications.preview.automation",
};

/** Previews of a notification and of the sounds, at the given volume. */
export function usePreviews(volume: number) {
  const { t } = useTranslation();
  const [errorKey, setErrorKey] = useState<"previewFailed" | "previewSoundFailed" | null>(null);
  const [previewStatus, setPreviewStatus] = useState<PreviewStatus>(null);
  const [soundPreview, setSoundPreview] = useState<SoundPreview | null>(null);
  const isPlayingRef = useRef(false);
  const nextSoundRef = useRef<SoundPreview | null>(null);

  useEffect(() => {
    if (!previewStatus || previewStatus === "inProgress") return;
    const timeoutId = window.setTimeout(() => setPreviewStatus(null), STATUS_SHOWN_MS);
    return () => window.clearTimeout(timeoutId);
  }, [previewStatus]);

  const previewNotification = async (eventType: NotificationEventType) => {
    setPreviewStatus("inProgress");
    setErrorKey(null);
    try {
      const { sent } = await getDesktopHostBridge().notifications.show({
        title: t(PREVIEW_TITLE_KEYS[eventType]),
        body: t("org.settings.notifications.preview.body"),
        silent: true,
      });
      setPreviewStatus(sent ? "success" : "failed");
    } catch (error) {
      console.error("Failed to preview notification", error);
      setPreviewStatus("failed");
      setErrorKey("previewFailed");
    }
  };

  /** Plays one sound at a time; while one plays, only the latest request waits. */
  const previewSound = async (eventType: NotificationEventType, soundId: NotificationSoundId) => {
    nextSoundRef.current = { eventType, soundId, volume };
    if (isPlayingRef.current) return;
    isPlayingRef.current = true;
    while (nextSoundRef.current) {
      const preview: SoundPreview = nextSoundRef.current;
      nextSoundRef.current = null;
      setPreviewStatus(null);
      setErrorKey(null);
      setSoundPreview(preview);
      try {
        const { played } = await getDesktopHostBridge().notifications.playSound({
          soundId: preview.soundId,
          volume: preview.volume,
        });
        if (!played) setErrorKey("previewSoundFailed");
      } catch (error) {
        console.error("Failed to preview notification sound", error);
        setErrorKey("previewSoundFailed");
      }
    }
    isPlayingRef.current = false;
    setSoundPreview(null);
  };

  return { errorKey, previewStatus, previewNotification, soundPreview, previewSound };
}
