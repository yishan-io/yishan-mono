import { ACTIONS } from "../contracts/actions";

/**
 * Default hotkey of each app shortcut, as a TanStack Hotkeys string (`Mod` is Cmd on macOS and
 * Ctrl elsewhere). The renderer declares its app hotkeys from these
 * (`renderer/shortcuts/appHotkeys.ts`), and the Electron main process reads them for native-menu
 * accelerators; the main process must never import the renderer (which would pull the whole
 * renderer graph into the main bundle).
 */
export const SHORTCUT_KEYS = {
  "open-keybindings": "Mod+/",
  "close-keybindings": "Escape",
  "new-tab": "Mod+Y",
  "close-tab": "Mod+W",
  "close-selected-workspace": "Mod+Shift+W",
  "create-workspace": "Mod+N",
  "open-terminal": "Mod+T",
  "open-agent-chat": "Mod+Shift+A",
  "open-claude-chat": "Mod+Shift+C",
  "open-browser": "Mod+Shift+B",
  "open-whiteboard": "Mod+Shift+T",
  "focus-agent-chat-composer": "Mod+L",
  "reload-browser-tab": "Mod+R",
  "activate-repo-pane": "Mod+Shift+R",
  "activate-files-pane": "Mod+Shift+F",
  "activate-changes-pane": "Mod+Shift+G",
  "activate-pr-pane": "Mod+Shift+P",
  "toggle-left-pane": "Mod+B",
  "select-previous-workspace": "Control+Meta+K",
  "select-next-workspace": "Control+Meta+J",
  "open-file-search": "Mod+P",
  [ACTIONS.WORKSPACE_OPEN_SELECTED_IN_EXTERNAL_APP]: "Mod+O",
  [ACTIONS.FILE_DELETE]: "Mod+Backspace",
  [ACTIONS.FILE_UNDO]: "Mod+Z",
} as const satisfies Record<string, string>;

/** Returns the default hotkey of one shortcut id, when present. */
export function getShortcutKeyById(id: string): string | undefined {
  return (SHORTCUT_KEYS as Readonly<Record<string, string>>)[id];
}
