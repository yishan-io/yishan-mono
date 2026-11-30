import { Box } from "@mui/material";
import { SessionHistoryMenu } from "@renderer/domains/agent";
import { useWorkspace } from "@renderer/domains/workspace";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { promoteTabWithCleanup } from "../../commands/tabCloseHandler";
import { closeAllTabsWithCleanup, closeOtherTabsWithCleanup } from "../../commands/tabCloseHandler";
import { findTabKind } from "../../registry/tabKinds";
import { selectPaneForTab } from "../../state/paneSelectors";
import { selectLayoutByWorkspaceId } from "../../state/paneSelectors";
import type { PaneLeaf, SplitPaneNode } from "../../state/split-pane";
import { splitPaneStore } from "../../state/splitPaneStore";
import { tabStore } from "../../state/tabStore";
import type { Tab } from "../../state/tabs";
import { WorkspaceTabSurfaceLayer } from "./WorkspaceTabSurfaceLayer";
import { SplitPaneContainer } from "./pane/SplitPaneContainer";
import { SplitPaneGroup } from "./pane/SplitPaneGroup";
import { paneTabCommands } from "./paneTabCommands";
import { usePaneTabHandlers } from "./usePaneTabHandlers";
import { useWorkspaceTabPlacements } from "./useWorkspaceTabPlacements";
import { toTabBarDescriptor } from "./workspaceSplitPane";

// ─── Per-workspace split pane ─────────────────────────────────────────────────

export type WorkspaceSplitPaneProps = {
  workspaceId: string;
  isActive: boolean;
  workspaceTabs: Tab[];
};

/**
 * Renders the split-pane layout for a single workspace.
 *
 * Each workspace gets its own instance, kept mounted in the DOM and hidden via
 * `display: none` when inactive, so terminals/editors preserve their state.
 */
export function WorkspaceSplitPane({ workspaceId, isActive, workspaceTabs }: WorkspaceSplitPaneProps) {
  const worktreePath = useWorkspace(workspaceId)?.worktreePath;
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
    const map = new Map<string, Tab>();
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
    setFocusContentRequestKey,
    setIsDraggingSplit,
  });

  // Pinning a preview makes it permanent.
  const handleTogglePinTab = useCallback(
    (tabId: string) => {
      if (tabById.get(tabId)?.preview) promoteTabWithCleanup(tabId);
      tabStore.getState().toggleTabPinned(tabId);
    },
    [tabById],
  );

  // ─── Tab icon resolver ──────────────────────────────────────────────────────

  const getTabIcon = useCallback(
    (tab: { id: string }) => {
      const fullTab = tabById.get(tab.id);
      if (!fullTab) return null;
      return findTabKind(fullTab.kind)?.renderIcon?.({ key: fullTab.id, title: fullTab.title, icon: fullTab.icon });
    },
    [tabById],
  );

  // ─── Tab content renderer ───────────────────────────────────────────────────

  const renderPaneContent = useCallback((_pane: PaneLeaf, _placeholder: HTMLDivElement | null) => null, []);

  // ─── Pane renderer ────────────────────────────────────────────────────────

  const renderPane = useCallback(
    (pane: PaneLeaf) => {
      const paneTabs = pane.tabIds
        .map((tabId) => tabById.get(tabId))
        .filter((tab): tab is Tab => tab != null)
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
          onPromoteTemporaryTab={promoteTabWithCleanup}
          onSplitDrop={handleSplitDrop}
          onSplitRight={handleSplitRight}
          onSplitDown={handleSplitDown}
          onFocusPane={handleFocusPane}
          onTabDragStart={handleTabDragStart}
          onTabDragEnd={handleTabDragEnd}
          onRenameTab={handleRenameTab}
          onHistoryClick={(event) => setHistoryMenuAnchor(event.currentTarget)}
          getTabIcon={getTabIcon}
          fetchAgentSessionFilePath={paneTabCommands.fetchAgentSessionFilePath}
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
      workspaceId,
      handleContentPlaceholderChange,
      renderPaneContent,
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
      />
      {workspace.worktreePath && (
        <SessionHistoryMenu
          cwd={workspace.worktreePath}
          anchorEl={historyMenuAnchor}
          onClose={() => setHistoryMenuAnchor(null)}
          onSelectSession={(session, title) => {
            paneTabCommands.openAgentChat({
              workspaceId,
              cwd: session.cwd?.trim() || workspace.worktreePath || "",
              title,
              sessionId: session.sessionId,
            });
          }}
        />
      )}
    </Box>
  );
}
