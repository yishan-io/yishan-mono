import { Box } from "@mui/material";
import {
  WorkspaceAgentChatSurface,
  agentChatStore,
  fetchAgentSessionFilePath,
  findTabWithSession,
} from "@renderer/domains/agent";
import { AgentIcon, SessionHistoryMenu } from "@renderer/domains/agent";
import { formatAgentSessionTitle } from "@renderer/domains/agent";
import { removeWebviewsForClosedTabs } from "@renderer/domains/browser";
import { FileSearchOverlay, getFileTreeIcon } from "@renderer/domains/files";
import {
  createNewWhiteboard,
  fileRpc,
  fileTabContentStore,
  markFileTabSaved,
  updateFileTabContent,
} from "@renderer/domains/files";
import { diffTabContentStore, gitRpc } from "@renderer/domains/git";

import { projectStore, supportsGitFeatures, useLastUsedExternalAppId } from "@renderer/domains/project";
import {
  disposeTerminalRuntimesForClosedTabs,
  forceFitTerminalRuntimes,
  terminalFocusStore,
  terminalSessionStore,
} from "@renderer/domains/terminal";
import { WorkspaceSplitPane, tabStore } from "@renderer/domains/workbench";
import type { WorkbenchTab } from "@renderer/domains/workbench";
import { TabPanel } from "@renderer/domains/workbench";
import { openTabWithContentSeed, retainOpenTabFocus } from "@renderer/domains/workbench";
import { useWorkspaces, workspaceSelectionStore } from "@renderer/domains/workspace";
import { isFolderWorkspace } from "@renderer/domains/workspace";
import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import { DARK_SURFACE_COLORS } from "@renderer/ui/theme";
import type { DesktopHostBridge } from "@shared/contracts/desktopBridge/desktopBridge";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { SYSTEM_FILE_MANAGER_APP_ID, findExternalAppPreset } from "../../../../shared/contracts/externalApps";
import {
  closeAllTabsWithCleanup,
  closeOtherTabsWithCleanup,
  closeTabWithCleanup,
} from "../../commands/tabCloseHandler";
import { useSelectedWorkspaceWithProject } from "../../selectors";
import { LaunchView } from "../launch/LaunchView";
import { type TabContentRendererCommands, useTabContentRenderer } from "../tab-content/useTabContentRenderer";
import { MainPaneTitleBarView } from "../title-bar/MainPaneTitleBarView";
import { MainPaneRightArea } from "./MainPaneRightArea";
import { WorkspaceErrorPaneView } from "./WorkspaceErrorPaneView";

/** Renders the primary workspace pane with split-pane tabbed content, per-tab views, and pane visibility controls. */
export function MainPaneView() {
  const selectedWorkspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const workspaces = useWorkspaces() ?? [];
  const selectedWorkspace = workspaces.find((workspace) => workspace.id === selectedWorkspaceId);
  const { selectedProject } = useSelectedWorkspaceWithProject();
  const isErrorWorkspace = selectedWorkspace?.state === "error";
  const tabs = tabStore((state) => state.tabs);
  const selectedTabId = tabStore((state) => state.selectedTabId);
  const agentChatTabIsRunningByTabId = agentChatStore(
    useShallow((state) =>
      Object.fromEntries(
        Object.entries(state.sessionsByTabId).map(([tabId, session]) => [tabId, session.state === "running"]),
      ),
    ),
  );
  const mergedCmd = useMemo(
    (): TabContentRendererCommands & { openEntryInExternalApp: DesktopHostBridge["openEntryInExternalApp"] } => ({
      openTab: openTabWithContentSeed,
      openEntryInExternalApp: (input) => getDesktopHostBridge().openEntryInExternalApp(input),
      markFileTabSaved,
      updateFileTabContent,
      writeFile: (input) => fileRpc().writeFile(input),
      readFile: (input) => fileRpc().readFile(input),
    }),
    [],
  );
  const lastUsedExternalAppId = useLastUsedExternalAppId();
  const lastUsedExternalAppPreset = lastUsedExternalAppId ? findExternalAppPreset(lastUsedExternalAppId) : null;
  const externalAppLabel = lastUsedExternalAppPreset
    ? `Open in ${lastUsedExternalAppPreset.label}`
    : "Open in external app";
  const [focusContentRequestKey, setFocusContentRequestKey] = useState(0);
  const renderTabContent = useTabContentRenderer({
    workspace: selectedWorkspace,
    externalAppLabel,
    focusContentRequestKey,
    cmd: mergedCmd,
    onOpenExternalApp: async (filePath) => {
      const workspaceWorktreePath = selectedWorkspace?.worktreePath;
      if (!workspaceWorktreePath) return;
      try {
        await mergedCmd.openEntryInExternalApp({
          workspaceWorktreePath,
          appId: lastUsedExternalAppId ?? SYSTEM_FILE_MANAGER_APP_ID,
          relativePath: filePath,
        });
      } catch (error) {
        console.error("Failed to open workspace file externally", error);
      }
    },
  });
  const renderAgentChatSurface = useCallback(
    (input: {
      tab: Extract<WorkbenchTab, { kind: "agent-chat" }>;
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
    }) => {
      return <WorkspaceAgentChatSurface key={input.tab.id} {...input} />;
    },
    [],
  );
  const gitCapable = !isFolderWorkspace(selectedWorkspace) && supportsGitFeatures(selectedProject?.sourceType);

  useEffect(() => {
    const browserTabIds = new Set(tabs.filter((tab) => tab.kind === "browser").map((tab) => tab.id));
    removeWebviewsForClosedTabs(browserTabIds);

    const terminalTabIds = new Set(tabs.filter((tab) => tab.kind === "terminal").map((tab) => tab.id));
    const agentChatTabIds = new Set(tabs.filter((tab) => tab.kind === "agent-chat").map((tab) => tab.id));
    terminalFocusStore.getState().retainOpenTabs(terminalTabIds);
    retainOpenTabFocus(agentChatTabIds);
    disposeTerminalRuntimesForClosedTabs(terminalTabIds);
  }, [tabs]);

  // Force-fit terminal runtimes when a terminal tab becomes the selected one so
  // the PTY surface fills the pane placeholder (Workbench presents, Terminal fits).
  useEffect(() => {
    const selectedTab = tabs.find((tab) => tab.id === selectedTabId);
    if (selectedTab?.kind !== "terminal") {
      return;
    }
    const terminalTabIds = tabs.filter((tab) => tab.kind === "terminal").map((tab) => tab.id);
    if (terminalTabIds.length === 0) {
      return;
    }
    const frameId = window.requestAnimationFrame(() => {
      forceFitTerminalRuntimes(terminalTabIds);
    });
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [tabs, selectedTabId]);

  const workspaceIdsWithTabs = useMemo(() => {
    const ids = new Set<string>();
    for (const tab of tabs) {
      ids.add(tab.workspaceId);
    }
    return ids;
  }, [tabs]);

  const tabsByWorkspaceId = useMemo(() => {
    const map = new Map<string, WorkbenchTab[]>();
    for (const tab of tabs) {
      let list = map.get(tab.workspaceId);
      if (!list) {
        list = [];
        map.set(tab.workspaceId, list);
      }
      list.push(tab);
    }
    return map;
  }, [tabs]);

  const hasSelectedWorkbenchTabs = workspaceIdsWithTabs.has(selectedWorkspaceId);

  return (
    <Box
      data-testid="dashboard-main"
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        bgcolor: (theme) =>
          theme.palette.mode === "dark" ? DARK_SURFACE_COLORS.mainPane : theme.palette.background.default,
      }}
    >
      <MainPaneTitleBarView />
      <Box sx={{ flex: 1, display: "flex", flexDirection: "row", overflow: "hidden" }}>
        {/* Main content area */}
        <Box sx={{ flex: 1, position: "relative", overflow: "hidden", minWidth: 0 }}>
          {isErrorWorkspace && selectedWorkspace ? (
            <WorkspaceErrorPaneView key={selectedWorkspace.id} workspace={selectedWorkspace} />
          ) : (
            <>
              {Array.from(workspaceIdsWithTabs).map((wsId) => (
                <Box
                  key={wsId}
                  sx={{
                    position: "absolute",
                    inset: 0,
                    display: wsId === selectedWorkspaceId ? "flex" : "none",
                    flexDirection: "column",
                  }}
                >
                  <WorkspaceSplitPane
                    workspaceId={wsId}
                    isActive={wsId === selectedWorkspaceId}
                    workspaceTabs={tabsByWorkspaceId.get(wsId) ?? []}
                    worktreePath={workspaces.find((ws) => ws.id === wsId)?.worktreePath}
                    agentChatTabIsRunningByTabId={agentChatTabIsRunningByTabId}
                    tabFileCommands={{
                      openTerminal: (input) => {
                        terminalSessionStore.getState().open(input);
                      },
                      createNewWhiteboard,
                      renameEntry: (input) => fileRpc().renameEntry(input),
                    }}
                    openTabRefreshCommands={{
                      readFile: (input) => fileRpc().readFile(input),
                      refreshFileTabFromDisk: fileTabContentStore.getState().refreshFromDisk,
                      readDiff: (input) => fileRpc().readDiff(input),
                      readCommitDiff: (input) => gitRpc().readCommitDiff(input),
                      readBranchComparisonDiff: (input) => gitRpc().readBranchComparisonDiff(input),
                      refreshDiffTabContent: diffTabContentStore.getState().update,
                    }}
                    fetchAgentSessionFilePath={fetchAgentSessionFilePath}
                    renderAgentIcon={(agentKind, label) => (
                      <AgentIcon agentKind={agentKind as never} context="tabMenu" label={label} />
                    )}
                    resolveFileTabIcon={(path) => getFileTreeIcon(path, false)}
                    renderSessionHistoryMenu={({ cwd, anchorEl, onClose, onSelectSession }) => (
                      <SessionHistoryMenu
                        cwd={cwd}
                        anchorEl={anchorEl}
                        onClose={onClose}
                        onSelectSession={onSelectSession}
                      />
                    )}
                    lastUsedExternalAppId={lastUsedExternalAppId}
                    findTabWithSession={findTabWithSession}
                    formatAgentSessionTitle={formatAgentSessionTitle}
                    renderTabContent={renderTabContent}
                    renderAgentChatSurface={renderAgentChatSurface}
                    closeTabWithCleanup={closeTabWithCleanup}
                    closeOtherTabsWithCleanup={closeOtherTabsWithCleanup}
                    closeAllTabsWithCleanup={closeAllTabsWithCleanup}
                  />
                </Box>
              ))}
              {!hasSelectedWorkbenchTabs && (
                <TabPanel active>
                  <LaunchView workspaceId={selectedWorkspaceId} />
                </TabPanel>
              )}
            </>
          )}
        </Box>

        <MainPaneRightArea
          selectedWorkspaceId={selectedWorkspaceId}
          gitCapable={gitCapable}
          isErrorWorkspace={isErrorWorkspace}
        />
      </Box>
      <FileSearchOverlay />
    </Box>
  );
}
