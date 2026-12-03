import { Box } from "@mui/material";
import { fileTreeStore } from "@renderer/domains/files";
import { gitProjectionStore, refreshWorkspaceGitChanges, useAllWorkspacesGitSync } from "@renderer/domains/git";
import { TaskHubView, refreshProgressingLocalTaskCount } from "@renderer/domains/local-task";
import { OverviewView } from "@renderer/domains/overview";
import {
  CreateProjectDialogView,
  useGitLocalProjectPromotion,
  useIsProjectsLoaded,
  useProjects,
} from "@renderer/domains/workspace";

import { SidePanesProvider } from "@renderer/app/contracts/sidePanes";
import { TabsProvider } from "@renderer/app/contracts/tabs";
import { useSidePanesValue } from "@renderer/app/features/shell/useSidePanesValue";
import { layoutStore } from "@renderer/app/state/layoutStore";
import { tabStore } from "@renderer/app/tabs/state/tabStore";
import { ScheduledJobView } from "@renderer/domains/scheduled-job";
import { sessionStore } from "@renderer/domains/session";
import {
  getWorkspaces,
  refreshWorkspaceLists,
  useSelectedWorkspace,
  workspaceSelectionStore,
} from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { SplitPaneLayout } from "@renderer/ui/common/SplitPaneLayout";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { LeftPane } from "../features/shell/LeftPane";
import { MainPane } from "../features/shell/MainPane";
import { toggleLeftPane, toggleRightPane } from "../features/shell/sidePanes";
import { useWorkspaceShortcuts } from "../features/shell/useWorkspaceShortcuts";
import { closeTab } from "../tabs/tabActions";
import { tabsApi } from "../tabs/tabsApi";
import { OnboardingView } from "./OnboardingView";
import { RouteOverlay } from "./RouteOverlay";
import {
  type Commands,
  useAppActions,
  useCloseOverlayOnOrgChange,
  useElementWidth,
  useGitRefresh,
  useWorkspaceLoad,
} from "./workspaceHooks";

/** The loaded workspaces, for the tab recovery coordinators. */

const LEFT_MIN_WIDTH = 240;
const MAIN_MIN_WIDTH = 520;
const SEPARATOR_PX = 16;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function closeOverlayPanel(): void {
  layoutStore.getState().setOverlayPanel(null);
}

/** Renders the workspace dashboard and tracks notification/running-task state for pane indicators. */
export function WorkspaceView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const layoutRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(1400);
  const [isCreateRepoOpen, setIsCreateRepoOpen] = useState(false);
  const sidePanes = useSidePanesValue(workspaceSelectionStore((state) => state.activeWorkspaceId));
  const leftWidth = layoutStore((state) => state.leftWidth);
  const projects = useProjects();
  const isProjectsLoaded = useIsProjectsLoaded();
  const { workspaceId: selectedWorkspaceId, workspace: selectedWorkspace } = useSelectedWorkspace();
  const selectedWorkspaceWorktreePath = selectedWorkspace?.localPath;
  const workspaceGitRefreshVersion = gitProjectionStore((state) =>
    selectedWorkspaceWorktreePath ? (state.gitRefreshVersionByWorktreePath?.[selectedWorkspaceWorktreePath] ?? 0) : 0,
  );
  const overlayPanel = layoutStore((state) => state.overlayPanel);
  const selectedOrganizationId = sessionStore((state) => state.selectedOrganizationId);
  // The command surface must stay referentially stable across renders: the
  // bootstrap effect keys on `cmd`, and a fresh object every render would
  // re-trigger workspace snapshot loads (which race and skip the local-folder
  // merge). The action members are stable module-level functions.
  const cmd: Commands = useMemo(
    () => ({
      activateWorkspace: workspaceSelectionStore.getState().activateWorkspace,
      toggleLeftPane,
      toggleRightPane,
      deleteSelectedFileTreeEntry: () => fileTreeStore.getState().requestDeleteSelection(),
      undoFileTreeOperation: () => fileTreeStore.getState().requestUndo(),
      selectTab: (tabId) => tabStore.getState().selectTab(tabId),
      closeTab,
      listTerminalSessions: (params) => daemonClient.call("terminal.listSessions", params ?? {}),
      setActiveWorkspace: (params) => daemonClient.call("workspace.setActive", params),
      openEntryInExternalApp: (input) => getDesktopHostBridge().apps.openEntry(input),
      refreshWorkspaceGitChanges,
      refreshProgressingLocalTaskCount,
      refreshWorkspaceLists,
    }),
    [],
  );
  useAllWorkspacesGitSync();
  useGitLocalProjectPromotion();
  const { leftCollapsed, onToggleLeftPane } = sidePanes;

  useAppActions({ cmd, navigate });
  useWorkspaceShortcuts();
  useWorkspaceLoad({ cmd, selectedOrganizationId });
  useCloseOverlayOnOrgChange(selectedOrganizationId, closeOverlayPanel);
  useElementWidth({
    elementRef: layoutRef,
    onWidthChange: setContainerWidth,
  });

  useGitRefresh({
    cmd,
    selectedWorkspaceId,
    selectedWorkspaceWorktreePath,
    workspaceGitRefreshVersion,
  });

  useEffect(() => {
    // fire-and-forget: command state owns load failures and stale-request protection.
    void cmd.setActiveWorkspace({ workspaceId: selectedWorkspaceId || undefined });
  }, [cmd, selectedWorkspaceId]);

  const leftSep = leftCollapsed ? 0 : SEPARATOR_PX;
  const maxLeftWidth = Math.max(LEFT_MIN_WIDTH, containerWidth - leftSep - MAIN_MIN_WIDTH);

  const resolvedLeftWidth = clamp(leftWidth, LEFT_MIN_WIDTH, maxLeftWidth);
  const hasProjects = projects.length > 0;

  // Ref to hold the drag origin so pointer-capture callbacks can compute deltas.
  const leftDragRef = useRef({ startX: 0, startWidth: 0 });

  const resizeLeftStart = useCallback(
    (clientXStart: number) => {
      if (leftCollapsed) return;
      leftDragRef.current = { startX: clientXStart, startWidth: resolvedLeftWidth };
    },
    [leftCollapsed, resolvedLeftWidth],
  );

  const resizeLeftMove = useCallback(
    (clientX: number) => {
      const { startX, startWidth } = leftDragRef.current;
      const delta = clientX - startX;
      const nextWidth = clamp(startWidth + delta, LEFT_MIN_WIDTH, maxLeftWidth);
      layoutStore.getState().setLeftPaneWidth(nextWidth);
    },
    [maxLeftWidth],
  );

  if (!isProjectsLoaded) {
    return null;
  }

  if (!hasProjects) {
    return (
      <SidePanesProvider value={sidePanes}>
        <Box sx={{ height: "100%" }}>
          <OnboardingView />
        </Box>
      </SidePanesProvider>
    );
  }

  return (
    <SidePanesProvider value={sidePanes}>
      <SplitPaneLayout
        layoutRef={layoutRef}
        position="left"
        collapsed={leftCollapsed}
        resizeLabel={t("layout.resize.left")}
        onResizeStart={resizeLeftStart}
        onResizeMove={resizeLeftMove}
        sideContent={
          <Box sx={{ width: resolvedLeftWidth, minWidth: resolvedLeftWidth, height: "100%" }}>
            <LeftPane
              onCreateRepository={() => {
                setIsCreateRepoOpen(true);
              }}
              onToggleLeftPane={onToggleLeftPane}
            />
          </Box>
        }
      >
        <Box sx={{ position: "relative", width: "100%", height: "100%", minWidth: 0 }}>
          <TabsProvider value={tabsApi}>
            <MainPane />
          </TabsProvider>
          {overlayPanel === "scheduledJob" ? (
            <RouteOverlay>
              <ScheduledJobView />
            </RouteOverlay>
          ) : overlayPanel === "overview" ? (
            <RouteOverlay>
              <OverviewView onClose={closeOverlayPanel} />
            </RouteOverlay>
          ) : overlayPanel === "tasks" ? (
            <RouteOverlay>
              <TaskHubView />
            </RouteOverlay>
          ) : null}
        </Box>
      </SplitPaneLayout>
      <CreateProjectDialogView open={isCreateRepoOpen} onClose={() => setIsCreateRepoOpen(false)} />
    </SidePanesProvider>
  );
}
