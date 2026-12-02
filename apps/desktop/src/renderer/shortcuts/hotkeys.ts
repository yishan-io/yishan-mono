import {
  type HotkeyPlatform,
  formatForDisplay,
  isModifierKey,
  matchesKeyboardEvent,
  normalizeHotkey,
  parseHotkey,
  validateHotkey,
} from "@tanstack/hotkeys";

export type { HotkeyPlatform } from "@tanstack/hotkeys";

/** The keyboard event fields a hotkey is read from; React and DOM keyboard events both have them. */
type KeyPress = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

/** Maps the Electron platform to the platform TanStack Hotkeys resolves `Mod` for. */
export function toHotkeyPlatform(platform: string | undefined): HotkeyPlatform {
  if (platform === "darwin") {
    return "mac";
  }

  return platform === "win32" ? "windows" : "linux";
}

/** The platform of this window; macOS when the host bridge is absent (tests, storybook). */
export function getHotkeyPlatform(): HotkeyPlatform {
  return toHotkeyPlatform(window.desktop?.platform ?? "darwin");
}

/** Returns true when the event presses one of the hotkeys. */
export function matchesAnyHotkey(event: KeyboardEvent, hotkeys: readonly string[], platform: HotkeyPlatform): boolean {
  return hotkeys.some((hotkey) => matchesKeyboardEvent(event, parseHotkey(hotkey, platform), platform));
}

/** Returns the canonical form of a hotkey ("Shift+Meta+P" → "Mod+Shift+P" on macOS), or undefined when it is invalid. */
export function normalizeShortcutHotkey(hotkey: string, platform: HotkeyPlatform): string | undefined {
  if (!hotkey.trim() || !validateHotkey(hotkey).valid) {
    return undefined;
  }

  return normalizeHotkey(hotkey, platform);
}

/**
 * Reads the hotkey a key press records, or undefined while only modifiers are held. Letters and
 * digits come from the physical key, so macOS Option combos record "Alt+P" rather than "Alt+π".
 */
export function hotkeyFromKeyPress(event: KeyPress, platform: HotkeyPlatform): string | undefined {
  if (isModifierKey(event.key)) {
    return undefined;
  }

  const physicalKey = /^Key[A-Z]$/.test(event.code)
    ? event.code.slice(3)
    : /^Digit\d$/.test(event.code)
      ? event.code.slice(5)
      : event.key;
  const modifiers = [
    event.ctrlKey && "Control",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    event.metaKey && "Meta",
  ].filter(Boolean);
  return normalizeShortcutHotkey([...modifiers, physicalKey].join("+"), platform);
}

/**
 * Display labels for a shortcut's hotkeys, one per key ("⌘", "⇧", "B"). Hotkeys that differ only
 * in their last key share one label for it: "1-9" for a digit run, "⌫/⌦" otherwise.
 */
export function formatShortcutKeys(hotkeys: readonly string[], platform: HotkeyPlatform): string[] {
  const labels = hotkeys.map((hotkey) => formatForDisplay(parseHotkey(hotkey, platform), { platform, parts: true }));
  const first = labels[0];
  if (!first) {
    return [];
  }

  const lastKeys = labels.map((parts) => parts.at(-1) ?? "");
  const isDigitRun = lastKeys.length > 1 && lastKeys.every((key) => /^\d$/.test(key));
  const lastKey = isDigitRun ? `${lastKeys[0]}-${lastKeys.at(-1)}` : [...new Set(lastKeys)].join("/");
  return [...first.slice(0, -1), lastKey];
}

/** One-line label for a shortcut's hotkeys: "⇧⌘B" on macOS, "Ctrl+Shift+B" elsewhere. */
export function formatShortcutLabel(hotkeys: readonly string[], platform: HotkeyPlatform): string {
  return formatShortcutKeys(hotkeys, platform).join(platform === "mac" ? "" : "+");
}
