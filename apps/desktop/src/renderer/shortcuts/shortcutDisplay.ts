import { type AppHotkeyId, appHotkeys } from "./appHotkeys";
import { formatHotkeyLabel, toHotkeyPlatform } from "./hotkeys";

/**
 * Label of a shortcut's hotkey ("⇧⌘B", "Ctrl+Shift+B"): the user's custom hotkey when one is
 * given, otherwise the default. Null for an unknown id or an unbound shortcut.
 */
export function getShortcutDisplayLabelById(
  shortcutId: string,
  platform: string,
  customHotkeys: Partial<Record<string, unknown>> = {},
): string | null {
  const appHotkey = (appHotkeys as Partial<Record<string, (typeof appHotkeys)[AppHotkeyId]>>)[shortcutId];
  if (!appHotkey) {
    return null;
  }

  const custom = customHotkeys[shortcutId];
  const hotkey = custom === undefined ? appHotkey.defaultHotkey : custom;
  return typeof hotkey === "string" ? formatHotkeyLabel(hotkey, toHotkeyPlatform(platform)) : null;
}
