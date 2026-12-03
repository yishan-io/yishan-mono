import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { NOTIFICATION_PREVIEW_STATUS_AUTO_HIDE_MS } from "@shared/notifications/notificationConstants";
import type {
  NotificationEventType,
  NotificationPreferences,
  NotificationSoundId,
} from "@shared/notifications/notificationPreferences";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { updateNotificationPreferences } from "../../mutations/notificationMutations";
import { getNotificationPreferences } from "../../queries/notificationPreferences";

type SoundPreview = { eventType: NotificationEventType; soundId: NotificationSoundId; volume: number };
type PreviewStatus = "inProgress" | "success" | "failed" | null;

const PREVIEW_TITLE_KEYS: Record<NotificationEventType, string> = {
  "run-finished": "org.settings.notifications.preview.runFinished",
  "run-failed": "org.settings.notifications.preview.runFailed",
  "pending-question": "org.settings.notifications.preview.pendingQuestion",
};

/** The edited preferences, saved on every change, and the notification and sound previews. */
export function useNotificationSettings() {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(getNotificationPreferences);
  const [isSaving, setIsSaving] = useState(false);
  const [errorKey, setErrorKey] = useState<"saveFailed" | "previewFailed" | "previewSoundFailed" | null>(null);
  const [previewStatus, setPreviewStatus] = useState<PreviewStatus>(null);
  const [soundPreview, setSoundPreview] = useState<SoundPreview | null>(null);
  const isPlayingRef = useRef(false);
  const nextSoundRef = useRef<SoundPreview | null>(null);

  useEffect(() => {
    if (!previewStatus || previewStatus === "inProgress") return;
    const timeoutId = window.setTimeout(() => setPreviewStatus(null), NOTIFICATION_PREVIEW_STATUS_AUTO_HIDE_MS);
    return () => window.clearTimeout(timeoutId);
  }, [previewStatus]);

  const save = async (patch: Partial<NotificationPreferences>) => {
    const nextDraft = { ...draft, ...patch };
    setDraft(nextDraft);
    setIsSaving(true);
    setErrorKey(null);
    setPreviewStatus(null);
    try {
      setDraft(await updateNotificationPreferences(nextDraft));
    } catch (error) {
      console.error("Failed to update notification preferences", error);
      setDraft(getNotificationPreferences());
      setErrorKey("saveFailed");
    } finally {
      setIsSaving(false);
    }
  };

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
    nextSoundRef.current = { eventType, soundId, volume: draft.volume };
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

  return {
    draft,
    /** Shows a value without saving it, while a slider is dragged. */
    setVolume: (volume: number) => setDraft({ ...draft, volume }),
    save,
    isSaving,
    errorKey,
    previewStatus,
    previewNotification,
    soundPreview,
    previewSound,
  };
}
