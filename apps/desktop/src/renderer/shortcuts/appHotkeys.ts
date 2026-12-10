import { ACTIONS } from "@shared/contracts/actions";
import { SHORTCUT_KEYS } from "@shared/shortcuts/shortcutKeyCatalog";
import { defineAppHotkeys } from "@tanstack/react-hotkeys";

/** Where a shortcut works: anywhere in the app, or on the workspace page with no popup open. */
type ShortcutArea = "global" | "workspace";

/** Declares one app shortcut: `meta.name` is the i18n key of its description, `meta.group` its area. */
function shortcut<const K extends keyof typeof SHORTCUT_KEYS>(id: K, descriptionKey: string, area: ShortcutArea) {
  return { hotkey: SHORTCUT_KEYS[id], meta: { name: descriptionKey, group: area } };
}

/**
 * Every shortcut the user can rebind. Each is registered with `useHotkey` by the component that
 * owns its action, so it works only while that component is mounted; the settings page lists them
 * all and stores the user's custom hotkeys.
 */
export const appHotkeys = defineAppHotkeys({
  "open-keybindings": shortcut("open-keybindings", "keybindings.actions.openKeybindings", "global"),
  "close-keybindings": shortcut("close-keybindings", "keybindings.actions.backToWorkspace", "global"),
  "new-tab": shortcut("new-tab", "keybindings.actions.newTab", "workspace"),
  "close-tab": shortcut("close-tab", "keybindings.actions.closeTab", "workspace"),
  "close-selected-workspace": shortcut("close-selected-workspace", "keybindings.actions.closeWorkspace", "workspace"),
  "create-workspace": shortcut("create-workspace", "keybindings.actions.createWorkspace", "workspace"),
  "open-terminal": shortcut("open-terminal", "keybindings.actions.openTerminal", "workspace"),
  "open-agent-chat": shortcut("open-agent-chat", "keybindings.actions.openAgentChat", "workspace"),
  "open-claude-chat": shortcut("open-claude-chat", "keybindings.actions.openClaudeCode", "workspace"),
  "open-browser": shortcut("open-browser", "keybindings.actions.openBrowser", "workspace"),
  "open-whiteboard": shortcut("open-whiteboard", "keybindings.actions.openWhiteboard", "workspace"),
  "focus-agent-chat-composer": shortcut(
    "focus-agent-chat-composer",
    "keybindings.actions.focusAgentChatComposer",
    "workspace",
  ),
  "reload-browser-tab": shortcut("reload-browser-tab", "keybindings.actions.reloadBrowserTab", "workspace"),
  "activate-repo-pane": shortcut("activate-repo-pane", "keybindings.actions.activateRepoPane", "workspace"),
  "activate-files-pane": shortcut("activate-files-pane", "keybindings.actions.activateFilesPane", "workspace"),
  "activate-changes-pane": shortcut("activate-changes-pane", "keybindings.actions.activateChangesPane", "workspace"),
  "activate-pr-pane": shortcut("activate-pr-pane", "keybindings.actions.activatePrPane", "workspace"),
  "toggle-left-pane": shortcut("toggle-left-pane", "keybindings.actions.toggleLeftPane", "workspace"),
  "select-previous-workspace": shortcut(
    "select-previous-workspace",
    "keybindings.actions.selectPreviousWorkspace",
    "workspace",
  ),
  "select-next-workspace": shortcut("select-next-workspace", "keybindings.actions.selectNextWorkspace", "workspace"),
  "open-file-search": shortcut("open-file-search", "keybindings.actions.openFileSearch", "workspace"),
  [ACTIONS.WORKSPACE_OPEN_SELECTED_IN_EXTERNAL_APP]: shortcut(
    ACTIONS.WORKSPACE_OPEN_SELECTED_IN_EXTERNAL_APP,
    "keybindings.actions.openSelectedFileInExternalApp",
    "workspace",
  ),
  [ACTIONS.FILE_DELETE]: shortcut(ACTIONS.FILE_DELETE, "keybindings.actions.deleteSelectedFileTreeEntry", "workspace"),
  [ACTIONS.FILE_UNDO]: shortcut(ACTIONS.FILE_UNDO, "keybindings.actions.undoFileTreeOperation", "workspace"),
});

declare module "@tanstack/react-hotkeys" {
  interface Register {
    appHotkeys: typeof appHotkeys;
  }
}

export type AppHotkeyId = keyof typeof appHotkeys;

/** `Mod+1` … `Mod+9` select the tab at that position in the active pane; they cannot be rebound. */
export const TAB_INDEX_HOTKEYS = [
  "Mod+1",
  "Mod+2",
  "Mod+3",
  "Mod+4",
  "Mod+5",
  "Mod+6",
  "Mod+7",
  "Mod+8",
  "Mod+9",
] as const;
