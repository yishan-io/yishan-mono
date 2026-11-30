import type { closeWorkspace, openCreateWorkspaceDialog } from "@renderer/domains/workspace";
import type { DesktopHostBridge } from "@shared/contracts/desktopBridge/desktopBridge";

/** The part of a tab the shortcuts read; App passes its tab store state. */
export type ShortcutTabState = {
  tabs: { id: string; kind: string }[];
  selectedTabId: string;
  getWorkspaceTabs: (workspaceId: string) => { id: string; pinned: boolean }[];
};

/** The part of the split-pane layout the shortcuts read and change; App passes its split-pane store state. */
export type ShortcutSplitPaneState = {
  getActivePane: (workspaceId: string) => { id: string; tabIds: string[] } | null | undefined;
  selectTab: (workspaceId: string, paneId: string, tabId: string) => void;
};

/**
 * Narrow action registry for the shortcut runtime (Desktop 11 Phase 46).
 *
 * The runtime needs only these members; it no longer consumes the composed
 * App command surface.
 */
export type ShortcutActionRegistry = {
  activateWorkspacePane: (pane: string) => void;
  closeTab: (tabId: string) => void;
  closeWorkspace: typeof closeWorkspace;
  deleteSelectedFileTreeEntry: () => void;
  focusWorkspaceFileTree: () => void;
  openCreateWorkspaceDialog: typeof openCreateWorkspaceDialog;
  openEntryInExternalApp: DesktopHostBridge["openEntryInExternalApp"];
  /** Opens a new agent chat in the workspace (its tab appears and is selected). */
  openAgentChat: (input: { workspaceId: string; cwd: string }) => void;
  /** Opens a new terminal session in the workspace (its tab appears and is selected). */
  openTerminal: (input: { workspaceId: string; title: string }) => void;
  openWorkspaceFileSearch: () => void;
  selectTab: (tabId: string) => void;
  /** Asks the selected agent chat to focus its composer. */
  focusAgentComposer: (tabId: string) => void;
  toggleLeftPaneVisibility: () => void;
  toggleRightPaneVisibility: () => void;
  undoFileTreeOperation: () => void;
};

export type KeyBindingScope = "global" | "workspace";

export type SupportedKeyBinding = {
  id: string;
  descriptionKey: string;
  scope: KeyBindingScope;
  macKeys: readonly string[];
  windowsKeys: readonly string[];
};

export type ShortContext = {
  pathname: string;
  isWorkspaceRoute: boolean;
  isPopupOpen: boolean;
  tabStoreState: ShortcutTabState;
  activeWorkspaceId: string;
  splitPaneStoreState: ShortcutSplitPaneState;
  terminalTabTitle: string;
  commands: ShortcutActionRegistry;
  navigate: (path: string) => void;
};

export type ShortcutDefinition = {
  id: string;
  descriptionKey: string;
  scope: KeyBindingScope;
  keys: string;
  run: (context: ShortContext, event: KeyboardEvent) => boolean;
};

export type ShortcutCatalogItem = {
  id: string;
  descriptionKey: string;
  scope: KeyBindingScope;
  keys: string;
};
