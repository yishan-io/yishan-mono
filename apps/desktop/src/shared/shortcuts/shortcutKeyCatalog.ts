import { ACTIONS } from "../contracts/actions";

/**
 * Shortcut id → default key catalog (desktop7 Phase 27 fix).
 *
 * Single source of truth for shortcut hotkeys, written as TanStack Hotkeys
 * strings (`Mod` is Cmd on macOS and Ctrl elsewhere). The renderer shortcut
 * registry (`renderer/shortcuts/keybindings.ts`) reads its `keys` from here,
 * and the Electron main process uses it for native-menu accelerators — the
 * main process must never import the renderer registry (which pulls the whole
 * renderer graph into the main bundle).
 */

export const SHORTCUT_KEYS = {
  "open-keybindings": ["Mod+/"],
  "close-keybindings": ["Escape"],
  "new-tab": ["Mod+Y"],
  "close-tab": ["Mod+W"],
  "close-selected-workspace": ["Mod+Shift+W"],
  "create-workspace": ["Mod+N"],
  "open-terminal": ["Mod+T"],
  "open-agent-chat": ["Mod+Shift+A"],
  "open-browser": ["Mod+Shift+B"],
  "open-whiteboard": ["Mod+Shift+T"],
  "focus-agent-chat-composer": ["Mod+L"],
  "reload-browser-tab": ["Mod+R"],
  "activate-repo-pane": ["Mod+Shift+R"],
  "activate-files-pane": ["Mod+Shift+F"],
  "activate-changes-pane": ["Mod+Shift+G"],
  "activate-pr-pane": ["Mod+Shift+P"],
  "toggle-left-pane": ["Mod+B"],
  "select-previous-workspace": ["Control+Meta+K"],
  "select-next-workspace": ["Control+Meta+J"],
  "open-file-search": ["Mod+P"],
  "select-tab-by-index": ["Mod+1", "Mod+2", "Mod+3", "Mod+4", "Mod+5", "Mod+6", "Mod+7", "Mod+8", "Mod+9"],
  [ACTIONS.WORKSPACE_OPEN_SELECTED_IN_EXTERNAL_APP]: ["Mod+O"],
  [ACTIONS.FILE_DELETE]: ["Mod+Backspace", "Mod+Delete"],
  [ACTIONS.FILE_UNDO]: ["Mod+Z"],
} as const satisfies Record<string, readonly string[]>;

/** Returns the default hotkeys for one shortcut id, when present. */
export function getShortcutKeysById(id: string): readonly string[] | undefined {
  return (SHORTCUT_KEYS as Readonly<Record<string, readonly string[]>>)[id];
}
