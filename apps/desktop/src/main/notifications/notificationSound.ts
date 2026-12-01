import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { NotificationSoundId } from "../../shared/notifications/notificationPreferences";
import { runCommand } from "../runtime/process";

const SOUNDS_DIRECTORY = "notification-sounds";

const SOUND_FILES: Record<NotificationSoundId, string> = {
  chime: "ding-dong.wav",
  ping: "three-note.wav",
  pop: "piano-notification.wav",
  zip: "zip.wav",
  alert: "bleep-descending.wav",
};

/**
 * Resolves the notification sound directory. Packaged builds use the `app.asar.unpacked` copy
 * because external players (afplay, paplay, powershell) cannot read files inside an asar archive.
 */
export function resolveSoundDirectory(): string {
  const executableDirectory = dirname(process.execPath);
  const resourceDirectory =
    process.platform === "darwin"
      ? resolve(executableDirectory, "../Resources")
      : resolve(executableDirectory, "resources");
  const candidates = [
    resolve(resourceDirectory, "app.asar.unpacked", "src", "assets", SOUNDS_DIRECTORY),
    resolve(process.cwd(), "src", "assets", SOUNDS_DIRECTORY),
    resolve(process.cwd(), "apps", "desktop", "src", "assets", SOUNDS_DIRECTORY),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? (candidates[0] as string);
}

function clampVolume(volume: number): number {
  return Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1;
}

/** Returns the player commands to try in order for the current platform. */
export function buildSoundCommands(platform: NodeJS.Platform, filePath: string, volume: number): string[][] {
  const level = clampVolume(volume);
  switch (platform) {
    case "darwin":
      return [["afplay", "-v", String(Number(level.toFixed(2))), filePath]];
    case "linux":
      return [
        ["paplay", `--volume=${Math.round(level * 65536)}`, filePath],
        ["aplay", filePath],
      ];
    case "win32":
      return [
        [
          "powershell",
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `(New-Object Media.SoundPlayer ${JSON.stringify(filePath)}).PlaySync()`,
        ],
      ];
    default:
      return [];
  }
}

/** Plays one notification sound; throws when the file is missing or every player fails. */
export async function playNotificationSound(soundId: NotificationSoundId, volume: number): Promise<void> {
  const filePath = join(resolveSoundDirectory(), SOUND_FILES[soundId]);
  if (!existsSync(filePath)) throw new Error(`Notification sound file not found: ${filePath}`);

  let lastFailure = `Unsupported platform for notification sound playback: ${process.platform}`;
  for (const command of buildSoundCommands(process.platform, filePath, volume)) {
    const result = await runCommand(command);
    if (result.exitCode === 0) return;
    lastFailure = result.error ?? `${command[0]} exited with code ${result.exitCode}: ${result.stderr.trim()}`;
  }
  throw new Error(lastFailure);
}
