import { Box } from "@mui/material";
import { AgentChatRecoveryCoordinator, listActivePiSessions } from "@renderer/domains/agent";
import { fileTreeStore } from "@renderer/domains/files";
import { gitProjectionStore, refreshWorkspaceGitChanges, useAllWorkspacesGitSync } from "@renderer/domains/git";
import { TaskHubView, refreshProgressingLocalTaskCount } from "@renderer/domains/local-task";
import { OverviewView } from "@renderer/domains/overview";
import {
  CreateProjectDialogView,
  useGitLocalProjectPromotion,
  useIsProjectsLoaded,
  useProjects,
} from "@renderer/domains/project";

import { WorkspacePaneVisibilityProvider } from "@renderer/app/contracts/paneVisibility";
import { ScheduledJobView } from "@renderer/domains/scheduled-job";
import { sessionStore } from "@renderer/domains/session";
import { TerminalRecoveryCoordinator } from "@renderer/domains/terminal";
import { terminalRpc } from "@renderer/domains/terminal";
import {
  SplitPaneLayout,
  layoutStore,
  openTab,
  setSelectedTab,
  tabStore,
  useWorkspacePaneVisibility,
} from "@renderer/domains/workbench";
import {
  WorkspaceLifecycleNoticeView,
  getWorkspaces,
  refreshWorkspaceLists,
  toggleLeftPaneVisibility,
  toggleRightPaneVisibility,
  workspaceSelectionStore,
} from "@renderer/domains/workspace";
import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { closeTabWithCleanup } from "../../app/commands/tabCloseHandler";
import { useSelectedWorkspaceWithProject } from "../../app/selectors";
import { LeftPaneView } from "../features/main-workspace-shell/LeftPaneView";
import { MainPaneView } from "../features/main-workspace-shell/MainPaneView";
import { overlayPanelStore } from "../workbench/overlayPanelStore";
import { OnboardingView } from "./OnboardingView";
import { RouteOverlay } from "./RouteOverlay";
import {
  type WorkspaceViewCommands,
  useCloseOverlayOnOrganizationChange,
  useElementWidthObserver,
  useWorkspaceAppActions,
  useWorkspaceBootstrap,
  useWorkspaceGitRefreshQueue,
} from "./workspaceHooks";

/** The loaded workspaces, for the tab recovery coordinators. */
const workspaceListAccess = { getState: () => ({ workspaces: getWorkspaces() }) };

const LEFT_MIN_WIDTH = 240;
const MAIN_MIN_WIDTH = 520;
const SEPARATOR_PX = 16;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Renders the workspace dashboard and tracks notification/running-task state for pane indicators. */
export function WorkspaceView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const layoutRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(1400);
  const [isCreateRepoOpen, setIsCreateRepoOpen] = useState(false);
  const paneVisibility = useWorkspacePaneVisibility(workspaceSelectionStore((state) => state.activeWorkspaceId));
  const leftWidth = layoutStore((state) => state.leftWidth);
  const projects = useProjects();
  const isProjectsLoaded = useIsProjectsLoaded();
  const { selectedWorkspaceId, selectedWorkspace } = useSelectedWorkspaceWithProject();
  const selectedWorkspaceWorktreePath = selectedWorkspace?.worktreePath;
  const workspaceGitRefreshVersion = gitProjectionStore((state) =>
    selectedWorkspaceWorktreePath ? (state.gitRefreshVersionByWorktreePath?.[selectedWorkspaceWorktreePath] ?? 0) : 0,
  );
  const overlayPanel = overlayPanelStore((state) => state.overlayPanel);
  const closeOverlayPanel = overlayPanelStore((state) => state.closeOverlayPanel);
  const selectedOrganizationId = sessionStore((state) => state.selectedOrganizationId);
  // The command surface must stay referentially stable across renders: the
  // bootstrap effect keys on `cmd`, and a fresh object every render would
  // re-trigger workspace snapshot loads (which race and skip the local-folder
  // merge). The action members are stable module-level functions.
  const cmd: WorkspaceViewCommands = useMemo(
    () => ({
      activateWorkspace: workspaceSelectionStore.getState().activateWorkspace,
      toggleLeftPaneVisibility,
      toggleRightPaneVisibility,
      deleteSelectedFileTreeEntry: () => fileTreeStore.getState().requestDeleteSelection(),
      undoFileTreeOperation: () => fileTreeStore.getState().requestUndo(),
      selectTab: setSelectedTab,
      closeTab: closeTabWithCleanup,
      openTab,
      listActivePiSessions,
      listTerminalSessions: (params) => terminalRpc().listSessions(params),
      setActiveWorkspace: (params) => terminalRpc().setActiveWorkspace(params),
      openEntryInExternalApp: (input) => getDesktopHostBridge().openEntryInExternalApp(input),
      refreshWorkspaceGitChanges,
      refreshProgressingLocalTaskCount,
      refreshWorkspaceLists,
    }),
    [],
  );
  useAllWorkspacesGitSync();
  useGitLocalProjectPromotion();
  const [terminalRecoveryCoordinator] = useState(() => new TerminalRecoveryCoordinator(tabStore, workspaceListAccess));
  const [agentChatRecoveryCoordinator] = useState(
    () => new AgentChatRecoveryCoordinator(tabStore, workspaceListAccess),
  );
  const { leftCollapsed, onToggleLeftPane } = paneVisibility;

  const handleCloseOverlayPanel = useCallback(() => {
    closeOverlayPanel();
  }, [closeOverlayPanel]);

  useWorkspaceAppActions({ cmd, navigate });
  useWorkspaceBootstrap({ cmd, terminalRecoveryCoordinator, agentChatRecoveryCoordinator, selectedOrganizationId });
  useCloseOverlayOnOrganizationChange(selectedOrganizationId, closeOverlayPanel);
  useElementWidthObserver({
    elementRef: layoutRef,
    onWidthChange: setContainerWidth,
  });
  useWorkspaceGitRefreshQueue({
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
      <WorkspacePaneVisibilityProvider value={paneVisibility}>
        <Box sx={{ height: "100%" }}>
          <OnboardingView />
        </Box>
        <WorkspaceLifecycleNoticeView />
      </WorkspacePaneVisibilityProvider>
    );
  }

  return (
    <WorkspacePaneVisibilityProvider value={paneVisibility}>
      <SplitPaneLayout
        layoutRef={layoutRef}
        position="left"
        collapsed={leftCollapsed}
        resizeLabel={t("layout.resize.left")}
        onResizeStart={resizeLeftStart}
        onResizeMove={resizeLeftMove}
        sideContent={
          <Box sx={{ width: resolvedLeftWidth, minWidth: resolvedLeftWidth, height: "100%" }}>
            <LeftPaneView
              onCreateRepository={() => {
                setIsCreateRepoOpen(true);
              }}
              onToggleLeftPane={onToggleLeftPane}
            />
          </Box>
        }
      >
        <Box sx={{ position: "relative", width: "100%", height: "100%", minWidth: 0 }}>
          <MainPaneView />
          {overlayPanel === "scheduledJob" ? (
            <RouteOverlay>
              <ScheduledJobView onClose={handleCloseOverlayPanel} />
            </RouteOverlay>
          ) : overlayPanel === "overview" ? (
            <RouteOverlay>
              <OverviewView onClose={handleCloseOverlayPanel} />
            </RouteOverlay>
          ) : overlayPanel === "tasks" ? (
            <RouteOverlay>
              <TaskHubView />
            </RouteOverlay>
          ) : null}
        </Box>
      </SplitPaneLayout>
      <CreateProjectDialogView open={isCreateRepoOpen} onClose={() => setIsCreateRepoOpen(false)} />
      <WorkspaceLifecycleNoticeView />
    </WorkspacePaneVisibilityProvider>
  );
}
