import { generateId } from "@shared/ids/generateId";
import { Notification, systemPreferences } from "electron";
import type {
  DispatchNotificationInput,
  NotificationDispatchResult,
  NotificationSoundPreviewResult,
  PlayNotificationSoundInput,
} from "../../shared/contracts/desktopBridge/notifications";
import * as sound from "./sound";

/** Handles renderer notification, sound preview, and microphone permission requests. */
export function createNotifications() {
  // Keep shown notifications referenced until closed; a collected Notification loses its OS handle.
  const activeNotifications = new Set<Notification>();

  return {
    dispatch(input: DispatchNotificationInput): NotificationDispatchResult {
      const notification = new Notification({ title: input.title, body: input.body, silent: input.silent });
      activeNotifications.add(notification);
      const release = () => activeNotifications.delete(notification);
      notification.on("click", release);
      notification.on("close", release);
      // macOS refuses notifications from an app that is not code-signed.
      notification.on("failed", (_event, error) => {
        release();
        console.warn("[notifications] notification failed:", error);
      });
      notification.show();
      return { sent: true, notificationId: generateId() };
    },

    async playSound(input: PlayNotificationSoundInput): Promise<NotificationSoundPreviewResult> {
      try {
        await sound.playSound(input.soundId, input.volume);
        return { played: true };
      } catch {
        return { played: false, reason: "sound-player-unavailable" };
      }
    },

    async requestMicrophoneAccess(): Promise<{ granted: boolean }> {
      if (process.platform !== "darwin") return { granted: true };
      const status = systemPreferences.getMediaAccessStatus("microphone");
      return { granted: status === "granted" || (await systemPreferences.askForMediaAccess("microphone")) };
    },
  };
}
