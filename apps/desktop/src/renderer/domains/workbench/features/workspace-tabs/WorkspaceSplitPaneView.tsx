import { Box } from "@mui/material";
import type { ExternalAppId } from "@renderer/domains/files";
import { CliSpinner } from "@renderer/ui/components/CliSpinner";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuMessageCircle, LuSquareTerminal } from "react-icons/lu";
import type { PaneLeaf, SplitPaneNode } from "../../../../domains/workbench/split-pane";
import { selectPaneForTab } from "../../../../domains/workbench/state/workbenchSelectors";
import type { WorkbenchTab } from "../../../../domains/workbench/tabs";
import { openTab, setSelectedTab as selectTab, toggleTabPinned } from "../../commands/tabCommands";
import { splitPaneStore } from "../../state/splitPaneStore";
import { tabStore } from "../../state/tabStore";
import { selectLayoutByWorkspaceId } from "../../state/workbenchSelectors";
import { WorkspaceTabSurfaceLayer } from "./WorkspaceTabSurfaceLayer";
import { SplitPaneContainer } from "./pane/SplitPaneContainer";
import { SplitPaneGroup } from "./pane/SplitPaneGroup";
import {
  type OpenTabAutoRefreshCommands,
  type RefreshableOpenTab,
  useOpenTabAutoRefresh,
} from "./useOpenTabAutoRefresh";
import { usePaneTabHandlers } from "./usePaneTabHandlers";
import { useWorkspaceTabPlacements } from "./useWorkspaceTabPlacements";
import { FaviconIcon, toTabBarDescriptor } from "./workspaceSplitPane";

// ─── Per-workspace split pane ─────────────────────────────────────────────────

export type WorkspaceSplitPaneProps = {
  workspaceId: string;
  isActive: boolean;
  workspaceTabs: WorkbenchTab[];
  /** Worktree path for the workspace backing this pane (App-composed data). */
  worktreePath: string | undefined;
  /** Agent-chat tabs with an active turn, resolved by the App composition layer. */
  agentChatTabIsRunningByTabId: Record<string, boolean>;
  /** Files tab-file commands used by tab gestures (App-composed; files-owned). */
  tabFileCommands: {
    /** Opens a new terminal session in the workspace (its tab appears and is selected). */
    openTerminal: (input: { workspaceId: string; title: string }) => void;
    /** Opens an agent chat in the workspace, or reveals the one that already shows `sessionId`. */
    openAgentChat: (input: { workspaceId: string; cwd: string; title?: string; sessionId?: string }) => void;
    /** Renames an agent chat as the user (the daemon keeps the name). */
    renameAgentChat: (sessionId: string, title: string) => void;
    createNewWhiteboard: (workspaceId: string) => Promise<string | null>;
    /** Renames the file a file tab shows, on disk first; the tab follows. */
    renameFile: (tabId: string, name: string) => Promise<void>;
  };
  /** Refreshes open diff tabs after backend changes (App-composed; git-owned). */
  openTabRefreshCommands: OpenTabAutoRefreshCommands;
  /** Resolves one agent transcript file path for the tab context menu (App-supplied). */
  fetchAgentSessionFilePath?: (sessionId: string) => Promise<string>;
  /** Renders one agent icon (App-supplied; agent-owned). */
  renderAgentIcon?: (agentKind: string, label?: string) => React.ReactNode;
  /** Resolves one file tab icon src (App-supplied; files-owned). */
  resolveFileTabIcon?: (path: string) => string;
  /** Renders the session-history menu for the tab bar (App-supplied; agent-owned). */
  renderSessionHistoryMenu?: (input: {
    cwd: string;
    anchorEl: HTMLElement | null;
    onClose: () => void;
    onSelectSession: (session: { sessionId: string; cwd?: string | null }, title: string) => void;
  }) => React.ReactNode;
  /** Last used external app id for "open in app" actions. */
  lastUsedExternalAppId: ExternalAppId | undefined;
  /** App-composed tab content renderer (product UI). */
  renderTabContent: (tab: WorkbenchTab, isSelected: boolean, isInActivePane: boolean) => React.ReactNode;
  /** Makes a preview tab permanent (App-owned: the Domain behind the tab ends its preview). */
  promoteTab: (tabId: string) => void;
  /** App-owned tab-close commands with resource cleanup. */
  closeTabWithCleanup: (tabId: string, options?: { preferredSelectedTabId?: string }) => void;
  closeOtherTabsWithCleanup: (tabId: string) => void;
  closeAllTabsWithCleanup: (tabId: string) => void;
  /** Whether the tab's content stays mounted while hidden (App-supplied). */
  isKeptMounted: (tab: WorkbenchTab) => boolean;
  /** App-composed portal surface for tabs that stay mounted (product UI). */
  renderKeptMountedSurface: (input: {
    tab: WorkbenchTab;
    isWorkspaceActive: boolean;
    isDraggingSplit: boolean;
    isSelected: boolean;
    isInActivePane: boolean;
    rect: { left: number; top: number; width: number; height: number } | null;
    paneId: string;
    lastKnownRectByTabIdRef: React.MutableRefObject<
      Record<string, { left: number; top: number; width: number; height: number }>
    >;
    handleFocusPane: (paneId: string) => void;
  }) => React.ReactNode;
};

/**
 * Renders the split-pane layout for a single workspace.
 *
 * Each workspace gets its own instance, kept mounted in the DOM and hidden via
 * `display: none` when inactive, so terminals/editors preserve their state.
 */
export function WorkspaceSplitPane({
  workspaceId,
  isActive,
  workspaceTabs,
  worktreePath,
  agentChatTabIsRunningByTabId,
  tabFileCommands,
  openTabRefreshCommands,
  fetchAgentSessionFilePath,
  renderAgentIcon,
  resolveFileTabIcon,
  renderSessionHistoryMenu,
  lastUsedExternalAppId,
  renderTabContent,
  isKeptMounted,
  renderKeptMountedSurface,
  closeTabWithCleanup,
  closeOtherTabsWithCleanup,
  closeAllTabsWithCleanup,
  promoteTab,
}: WorkspaceSplitPaneProps) {
  // Stable identity: passed to tab handlers + open-tab auto-refresh; a fresh
  // object every render would re-run their effects on each render.
  const cmd = useMemo(
    () => ({
      openTab,
      closeTab: closeTabWithCleanup,
      selectTab,
      ...tabFileCommands,
    }),
    [closeTabWithCleanup, tabFileCommands],
  );
  const selectedTabId = tabStore((state) => state.selectedTabId);
  const workspace = { worktreePath };
  const [focusContentRequestKey, setFocusContentRequestKey] = useState(0);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [historyMenuAnchor, setHistoryMenuAnchor] = useState<HTMLElement | null>(null);
  const didSyncPaneSelectionRef = useRef(false);
  const lastKnownRectByTabIdRef = useRef<Record<string, { left: number; top: number; width: number; height: number }>>(
    {},
  );

  const layout = splitPaneStore((state) => selectLayoutByWorkspaceId(state, workspaceId));
  const splitRoot = layout?.root;
  const activePaneId = layout?.activePaneId ?? "";
  const { tabPlacements, handleContentPlaceholderChange } = useWorkspaceTabPlacements({ splitRoot, activePaneId });

  const tabById = useMemo(() => {
    const map = new Map<string, WorkbenchTab>();
    for (const tab of workspaceTabs) {
      map.set(tab.id, tab);
    }
    return map;
  }, [workspaceTabs]);

  // Sync workspace tabs into this workspace's layout
  const previousTabIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const currentTabIds = new Set(workspaceTabs.map((tab) => tab.id));
    const previousTabIds = previousTabIdsRef.current;

    for (const tabId of currentTabIds) {
      if (!previousTabIds.has(tabId)) {
        const existingPane = selectPaneForTab(splitPaneStore.getState(), workspaceId, tabId);
        if (!existingPane) {
          splitPaneStore.getState().registerTabInPane(workspaceId, tabId);
        }
      }
    }

    for (const tabId of previousTabIds) {
      if (!currentTabIds.has(tabId)) {
        splitPaneStore.getState().unregisterTabFromPane(workspaceId, tabId);
      }
    }

    previousTabIdsRef.current = currentTabIds;
  }, [workspaceId, workspaceTabs]);

  // Sync tabStore.selectedTabId to splitPaneStore when a tab is selected programmatically
  useEffect(() => {
    if (!didSyncPaneSelectionRef.current) {
      didSyncPaneSelectionRef.current = true;
      return;
    }
    if (!selectedTabId || !isActive) return;

    const tab = tabById.get(selectedTabId);
    if (!tab || tab.workspaceId !== workspaceId) return;

    const pane = selectPaneForTab(splitPaneStore.getState(), workspaceId, selectedTabId);
    if (!pane) return;

    if (pane.selectedTabId !== selectedTabId || activePaneId !== pane.id) {
      splitPaneStore.getState().selectTab(workspaceId, pane.id, selectedTabId);
    }
  }, [selectedTabId, isActive, workspaceId, activePaneId, tabById]);

  // Auto-refresh open diff tabs (file tabs refresh themselves in the files domain)
  const refreshableTabs = useMemo(
    (): RefreshableOpenTab[] =>
      workspaceTabs.flatMap((tab) =>
        tab.kind === "diff"
          ? [{ id: tab.id, kind: "diff" as const, path: tab.data.path, source: tab.data.source }]
          : [],
      ),
    [workspaceTabs],
  );

  useOpenTabAutoRefresh({
    workspaceId,
    tabs: refreshableTabs,
    commands: openTabRefreshCommands,
  });

  // ─── Pane tab handlers ──────────────────────────────────────────────────────

  const {
    handleSelectTab,
    handleCloseTab,
    handleCreateTab,
    handleRenameTab,
    handleReorderTab,
    handleSplitDrop,
    handleFocusPane,
    handleTabDragStart,
    handleTabDragEnd,
    handleSplitRight,
    handleSplitDown,
    handleSplitRatioChange,
  } = usePaneTabHandlers({
    workspaceId,
    workspaceTabs,
    workspace,
    cmd,
    setFocusContentRequestKey,
    setIsDraggingSplit,
  });

  // Pinning a preview makes it permanent.
  const handleTogglePinTab = useCallback(
    (tabId: string) => {
      if (tabById.get(tabId)?.preview) promoteTab(tabId);
      toggleTabPinned(tabId);
    },
    [tabById, promoteTab],
  );

  // ─── Tab icon resolver ──────────────────────────────────────────────────────

  const getTabIcon = useCallback(
    (tab: { id: string; kind?: string }) => {
      const fullTab = tabById.get(tab.id);
      if (fullTab?.kind === "terminal") {
        if (fullTab.data.agentKind) {
          return renderAgentIcon ? renderAgentIcon(fullTab.data.agentKind) : <LuSquareTerminal size={14} />;
        }
        return <LuSquareTerminal size={14} />;
      }
      if (fullTab?.kind === "agent-chat" || fullTab?.kind === "agent-subagent") {
        return agentChatTabIsRunningByTabId[fullTab.id] ? <CliSpinner fontSize={14} /> : <LuMessageCircle size={14} />;
      }
      if (fullTab?.kind === "browser") return <FaviconIcon url={fullTab.data.faviconUrl} size={14} />;
      if (fullTab?.kind === "file" || fullTab?.kind === "media" || fullTab?.kind === "diff") {
        // A file tab's title is the file name, which is all the icon needs.
        const iconPath = fullTab.kind === "diff" ? fullTab.data.path : fullTab.title;
        return (
          <Box
            component="img"
            src={resolveFileTabIcon ? resolveFileTabIcon(iconPath) : ""}
            alt=""
            sx={{ width: 14, height: 14, flexShrink: 0 }}
          />
        );
      }
      return null;
    },
    [tabById, agentChatTabIsRunningByTabId, renderAgentIcon, resolveFileTabIcon],
  );

  // ─── Tab content renderer ───────────────────────────────────────────────────

  const renderPaneContent = useCallback((_pane: PaneLeaf, _placeholder: HTMLDivElement | null) => null, []);

  // ─── Pane renderer ────────────────────────────────────────────────────────

  const renderPane = useCallback(
    (pane: PaneLeaf) => {
      const paneTabs = pane.tabIds
        .map((tabId) => tabById.get(tabId))
        .filter((tab): tab is WorkbenchTab => tab != null)
        .sort((a, b) => {
          if (a.pinned === b.pinned) return 0;
          return a.pinned ? -1 : 1;
        })
        .map(toTabBarDescriptor);

      return (
        <SplitPaneGroup
          key={pane.id}
          pane={pane}
          isActive={pane.id === activePaneId}
          tabs={paneTabs}
          isDraggingSplit={isDraggingSplit}
          onSelectTab={handleSelectTab}
          onCloseTab={handleCloseTab}
          onCloseOtherTabs={closeOtherTabsWithCleanup}
          onCloseAllTabs={closeAllTabsWithCleanup}
          onTogglePinTab={handleTogglePinTab}
          onReorderTab={handleReorderTab}
          onCreateTab={handleCreateTab}
          onPromoteTemporaryTab={promoteTab}
          onSplitDrop={handleSplitDrop}
          onSplitRight={handleSplitRight}
          onSplitDown={handleSplitDown}
          onFocusPane={handleFocusPane}
          onTabDragStart={handleTabDragStart}
          onTabDragEnd={handleTabDragEnd}
          onRenameTab={handleRenameTab}
          onHistoryClick={(event) => setHistoryMenuAnchor(event.currentTarget)}
          getTabIcon={getTabIcon}
          fetchAgentSessionFilePath={fetchAgentSessionFilePath}
          disabled={!workspaceId}
          onContentPlaceholderChange={handleContentPlaceholderChange}
          renderContent={renderPaneContent}
        />
      );
    },
    [
      activePaneId,
      isDraggingSplit,
      tabById,
      handleSelectTab,
      handleCloseTab,
      handleRenameTab,
      handleReorderTab,
      handleCreateTab,
      handleSplitDrop,
      handleSplitRight,
      handleSplitDown,
      handleFocusPane,
      handleTabDragStart,
      handleTabDragEnd,
      getTabIcon,
      handleTogglePinTab,
      promoteTab,
      fetchAgentSessionFilePath,
      workspaceId,
      handleContentPlaceholderChange,
      renderPaneContent,
      closeOtherTabsWithCleanup,
      closeAllTabsWithCleanup,
    ],
  );

  if (!splitRoot) return null;

  return (
    <Box sx={{ position: "relative", height: "100%" }}>
      <SplitPaneContainer node={splitRoot} renderPane={renderPane} onSplitRatioChange={handleSplitRatioChange} />
      <WorkspaceTabSurfaceLayer
        isActive={isActive}
        isDraggingSplit={isDraggingSplit}
        workspaceTabs={workspaceTabs}
        tabPlacements={tabPlacements}
        lastKnownRectByTabIdRef={lastKnownRectByTabIdRef}
        handleFocusPane={handleFocusPane}
        renderTabContent={renderTabContent}
        isKeptMounted={isKeptMounted}
        renderKeptMountedSurface={renderKeptMountedSurface}
      />
      {workspace?.worktreePath &&
        renderSessionHistoryMenu?.({
          cwd: workspace.worktreePath,
          anchorEl: historyMenuAnchor,
          onClose: () => setHistoryMenuAnchor(null),
          onSelectSession: (session, title) => {
            tabFileCommands.openAgentChat({
              workspaceId,
              cwd: session.cwd?.trim() || workspace.worktreePath || "",
              title,
              sessionId: session.sessionId,
            });
          },
        })}
    </Box>
  );
}
