import { getRendererPlatform } from "@renderer/platform/platform";
import { type HotkeyPlatform, formatForDisplay, parseHotkey } from "@tanstack/hotkeys";

export type { HotkeyPlatform } from "@tanstack/hotkeys";

/** Maps the Electron platform to the platform TanStack Hotkeys resolves `Mod` for. */
export function toHotkeyPlatform(platform: string | undefined): HotkeyPlatform {
  if (platform === "darwin") {
    return "mac";
  }

  return platform === "win32" ? "windows" : "linux";
}

/** The platform of this window; macOS when the host bridge is absent (tests, storybook). */
export function getHotkeyPlatform(): HotkeyPlatform {
  return toHotkeyPlatform(getRendererPlatform());
}

/** Display labels for a hotkey, one per key: ["⇧", "⌘", "B"] on macOS, ["Ctrl", "Shift", "B"] elsewhere. */
export function formatHotkeyKeys(hotkey: string, platform: HotkeyPlatform): string[] {
  return formatForDisplay(parseHotkey(hotkey, platform), { platform, parts: true });
}

/** One-line label for a hotkey: "⇧⌘B" on macOS, "Ctrl+Shift+B" elsewhere. */
export function formatHotkeyLabel(hotkey: string, platform: HotkeyPlatform): string {
  return formatHotkeyKeys(hotkey, platform).join(platform === "mac" ? "" : "+");
}
