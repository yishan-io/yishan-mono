import type { closeTab, openTab, setSelectedTab } from "@renderer/domains/workbench";
import type {
  activateWorkspacePane,
  closeWorkspace,
  focusWorkspaceFileTree,
  openCreateWorkspaceDialog,
  toggleLeftPaneVisibility,
  toggleRightPaneVisibility,
} from "@renderer/domains/workspace";
import type { DesktopHostBridge } from "@shared/contracts/desktopBridge/desktopBridge";
import type { SplitPaneStoreState } from "../domains/workbench/state/splitPaneStore";
import type { TabStoreState } from "../domains/workbench/state/tabStore";

/**
 * Narrow action registry for the shortcut runtime (Desktop 11 Phase 46).
 *
 * The runtime needs only these members; it no longer consumes the composed
 * App command surface.
 */
export type ShortcutActionRegistry = {
  activateWorkspacePane: typeof activateWorkspacePane;
  closeTab: typeof closeTab;
  closeWorkspace: typeof closeWorkspace;
  deleteSelectedFileTreeEntry: () => void;
  focusWorkspaceFileTree: typeof focusWorkspaceFileTree;
  openCreateWorkspaceDialog: typeof openCreateWorkspaceDialog;
  openEntryInExternalApp: DesktopHostBridge["openEntryInExternalApp"];
  openTab: typeof openTab;
  /** Opens a new agent chat in the workspace (its tab appears and is selected). */
  openAgentChat: (input: { workspaceId: string; cwd: string }) => void;
  /** Opens a new terminal session in the workspace (its tab appears and is selected). */
  openTerminal: (input: { workspaceId: string; title: string }) => void;
  openWorkspaceFileSearch: () => void;
  selectTab: typeof setSelectedTab;
  toggleLeftPaneVisibility: typeof toggleLeftPaneVisibility;
  toggleRightPaneVisibility: typeof toggleRightPaneVisibility;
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
  tabStoreState: TabStoreState;
  activeWorkspaceId: string;
  splitPaneStoreState: SplitPaneStoreState;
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
