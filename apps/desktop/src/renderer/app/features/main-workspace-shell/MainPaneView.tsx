import { Box } from "@mui/material";
import { WorkspaceSplitPane } from "@renderer/app/features/workspace-tabs/WorkspaceSplitPaneView";
import { useWorkspaceTabShortcuts } from "@renderer/app/features/workspace-tabs/useWorkspaceTabShortcuts";
import { retainOpenTabFocus } from "@renderer/app/runtime/tabFocusIntent";
import { tabStore } from "@renderer/app/state/tabStore";
import type { Tab } from "@renderer/app/state/tabs";
import { FileSearchOverlay } from "@renderer/domains/files";
import {
  disposeTerminalRuntimesForClosedTabs,
  forceFitTerminalRuntimes,
  terminalFocusStore,
} from "@renderer/domains/terminal";
import { supportsGitFeatures } from "@renderer/domains/workspace";
import { useWorkspaces, workspaceSelectionStore } from "@renderer/domains/workspace";
import { isFolderWorkspace } from "@renderer/domains/workspace";
import { DARK_SURFACE_COLORS } from "@renderer/ui/theme";
import { useEffect, useMemo } from "react";
import { useSelectedWorkspaceWithProject } from "../../selectors";
import { LaunchView } from "../launch/LaunchView";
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
  const gitCapable = !isFolderWorkspace(selectedWorkspace) && supportsGitFeatures(selectedProject?.sourceType);
  useWorkspaceTabShortcuts();

  useEffect(() => {
    const terminalTabIds = new Set(tabs.filter((tab) => tab.kind === "terminal").map((tab) => tab.id));
    terminalFocusStore.getState().retainOpenTabs(terminalTabIds);
    retainOpenTabFocus(new Set(tabs.map((tab) => tab.id)));
    disposeTerminalRuntimesForClosedTabs(terminalTabIds);
  }, [tabs]);

  // Force-fit terminal runtimes when a terminal tab becomes the selected one so
  // the PTY surface fills the pane placeholder (the shell presents, Terminal fits).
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
    const map = new Map<string, Tab[]>();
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

  const hasSelectedWorkspaceTabs = workspaceIdsWithTabs.has(selectedWorkspaceId);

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
                  />
                </Box>
              ))}
              {!hasSelectedWorkspaceTabs && (
                <Box sx={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}>
                  <LaunchView workspaceId={selectedWorkspaceId} />
                </Box>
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
