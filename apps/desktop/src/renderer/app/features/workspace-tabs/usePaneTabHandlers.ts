import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { Tab } from "../../state/tabs";
import type { SplitDropRegion } from "./pane/SplitDropZone";
import { resolveDropResult } from "./pane/SplitDropZone";
import type { TabBarCreateOption } from "./pane/TabBar";

import { closeTabWithCleanup } from "../../commands/tabCloseHandler";
import { selectPane } from "../../state/paneSelectors";
import { splitPaneStore } from "../../state/splitPaneStore";
import { tabStore } from "../../state/tabStore";
import { paneTabCommands as cmd } from "./paneTabCommands";

export type UsePaneTabHandlersOptions = {
  workspaceId: string;
  workspaceTabs: Tab[];
  workspace: { worktreePath?: string } | undefined;
  setFocusContentRequestKey: React.Dispatch<React.SetStateAction<number>>;
  setIsDraggingSplit: React.Dispatch<React.SetStateAction<boolean>>;
};

function selectTab(tabId: string): void {
  tabStore.getState().selectTab(tabId);
}

/**
 * Returns all tab and pane event handlers for a single workspace split-pane view.
 */
export function usePaneTabHandlers({
  workspaceId,
  workspaceTabs,
  workspace,
  setFocusContentRequestKey,
  setIsDraggingSplit,
}: UsePaneTabHandlersOptions) {
  const { t } = useTranslation();
  const workspaceWorktreePath = workspace?.worktreePath;

  const handleSelectTab = useCallback(
    (paneId: string, tabId: string) => {
      splitPaneStore.getState().selectTab(workspaceId, paneId, tabId);
      selectTab(tabId);
    },
    [workspaceId],
  );

  const handleCloseTab = useCallback(
    (tabId: string) => {
      splitPaneStore.getState().unregisterTabFromPane(workspaceId, tabId);
      closeTabWithCleanup(tabId);
    },
    [workspaceId],
  );

  const handleCreateTab = useCallback(
    (option: TabBarCreateOption) => {
      if (option === "terminal") {
        cmd.openTerminal({ workspaceId, title: t("terminal.title") });
        return;
      }
      if (option === "browser") {
        cmd.openBrowser({ workspaceId });
        return;
      }
      if (option === "agent-chat") {
        cmd.openAgentChat({ workspaceId, title: t("agentChat.title"), cwd: workspaceWorktreePath ?? "" });
        return;
      }
      if (option === "whiteboard") {
        void cmd.createNewWhiteboard(workspaceId);
        return;
      }
    },
    [workspaceId, t, workspaceWorktreePath],
  );

  const handleRenameTab = useCallback(
    async (tabId: string, title: string) => {
      const tab = workspaceTabs.find((item) => item.id === tabId);
      if (!tab) return;

      if (tab.kind === "agent-chat") {
        cmd.renameAgentChat(tabId, title);
        return;
      }
      if (tab.kind !== "file" || !workspaceWorktreePath) return;

      try {
        await cmd.renameFile(tabId, title);
      } catch (error) {
        console.error("Failed to rename workspace file from tab", error);
      }
    },
    [workspaceTabs, workspaceWorktreePath],
  );

  const handleReorderTab = useCallback(
    (paneId: string, draggedTabId: string, targetTabId: string, position: "before" | "after") => {
      splitPaneStore.getState().reorderTab(workspaceId, paneId, draggedTabId, targetTabId, position);
    },
    [workspaceId],
  );

  const handleSplitDrop = useCallback(
    (tabId: string, targetPaneId: string, region: SplitDropRegion) => {
      const result = resolveDropResult(region);
      if (!result) return;

      if ("center" in result) {
        splitPaneStore.getState().moveTab(workspaceId, tabId, targetPaneId);
      } else {
        splitPaneStore.getState().splitPane(workspaceId, {
          tabId,
          targetPaneId,
          direction: result.direction,
          placement: result.placement,
        });
      }

      selectTab(tabId);
      setFocusContentRequestKey((key) => key + 1);
      setIsDraggingSplit(false);
    },
    [workspaceId, setFocusContentRequestKey, setIsDraggingSplit],
  );

  const handleFocusPane = useCallback(
    (paneId: string) => {
      splitPaneStore.getState().setActivePane(workspaceId, paneId);
      const pane = selectPane(splitPaneStore.getState(), workspaceId, paneId);
      if (pane?.selectedTabId) {
        selectTab(pane.selectedTabId);
      }
    },
    [workspaceId],
  );

  const performSplit = useCallback(
    (paneId: string, direction: "horizontal" | "vertical") => {
      const pane = selectPane(splitPaneStore.getState(), workspaceId, paneId);
      if (!pane?.selectedTabId || pane.tabIds.length <= 1) return;
      const movedTabId = pane.selectedTabId;
      splitPaneStore.getState().splitPane(workspaceId, {
        tabId: movedTabId,
        targetPaneId: paneId,
        direction,
        placement: "second",
      });
      selectTab(movedTabId);
      setFocusContentRequestKey((key) => key + 1);
    },
    [workspaceId, setFocusContentRequestKey],
  );

  const handleSplitRight = useCallback((paneId: string) => performSplit(paneId, "horizontal"), [performSplit]);

  const handleSplitDown = useCallback((paneId: string) => performSplit(paneId, "vertical"), [performSplit]);

  const handleTabDragStart = useCallback(() => setIsDraggingSplit(true), [setIsDraggingSplit]);
  const handleTabDragEnd = useCallback(() => setIsDraggingSplit(false), [setIsDraggingSplit]);

  const handleSplitRatioChange = useCallback(
    (branchId: string, ratio: number) => {
      splitPaneStore.getState().updateSplitRatio(workspaceId, branchId, ratio);
    },
    [workspaceId],
  );

  return {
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
  };
}
