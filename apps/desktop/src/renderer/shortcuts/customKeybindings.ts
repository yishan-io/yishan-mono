import { type HotkeyPlatform, normalizeShortcutHotkey } from "./hotkeys";
import type { ShortcutDefinition } from "./types";

export type ShortcutConflict = {
  hotkey: string;
  shortcutIds: string[];
};

/** Maps each canonical hotkey to the shortcuts bound to it. */
function shortcutIdsByHotkey(
  definitions: readonly ShortcutDefinition[],
  platform: HotkeyPlatform,
): Map<string, Set<string>> {
  const idsByHotkey = new Map<string, Set<string>>();
  for (const definition of definitions) {
    for (const hotkey of definition.keys) {
      const normalized = normalizeShortcutHotkey(hotkey, platform);
      if (!normalized) {
        continue;
      }

      const ids = idsByHotkey.get(normalized) ?? new Set<string>();
      ids.add(definition.id);
      idsByHotkey.set(normalized, ids);
    }
  }

  return idsByHotkey;
}

/** Lists the hotkeys bound to more than one shortcut. */
export function detectShortcutConflicts(
  definitions: readonly ShortcutDefinition[],
  platform: HotkeyPlatform,
): ShortcutConflict[] {
  return [...shortcutIdsByHotkey(definitions, platform).entries()]
    .filter(([, ids]) => ids.size > 1)
    .map(([hotkey, ids]) => ({ hotkey, shortcutIds: [...ids] }));
}

/** Lists the shortcuts, other than `exceptId`, already bound to `hotkey`. */
export function findShortcutsUsingHotkey(
  hotkey: string,
  definitions: readonly ShortcutDefinition[],
  platform: HotkeyPlatform,
  exceptId: string,
): string[] {
  const normalized = normalizeShortcutHotkey(hotkey, platform);
  if (!normalized) {
    return [];
  }

  const ids = shortcutIdsByHotkey(definitions, platform).get(normalized) ?? new Set<string>();
  return [...ids].filter((id) => id !== exceptId);
}
