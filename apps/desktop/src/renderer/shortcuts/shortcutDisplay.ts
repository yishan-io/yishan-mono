import { formatShortcutLabel, toHotkeyPlatform } from "./hotkeys";
import { getShortcutKeys } from "./keybindings";

/** Returns the platform-specific label of one shortcut's default hotkeys ("⇧⌘B", "Ctrl+Shift+B"). */
export function getShortcutDisplayLabelById(shortcutId: string, platform: string): string | null {
  const keys = getShortcutKeys(shortcutId);
  return keys?.length ? formatShortcutLabel(keys, toHotkeyPlatform(platform)) : null;
}
