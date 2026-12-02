import { popupStore } from "@renderer/app/state/popupStore";
import { tabStore } from "@renderer/app/tabs/state/tabStore";
import { agentSessionStore, restoreAgentChatSessionsFromDaemon } from "@renderer/domains/agent";
import { openBrowser } from "@renderer/domains/browser";
import { SYSTEM_FILE_MANAGER_APP_ID } from "@renderer/domains/files";
import type { refreshWorkspaceGitChanges } from "@renderer/domains/git";
import type { refreshProgressingLocalTaskCount } from "@renderer/domains/local-task";
import { restoreTerminalSessionsFromDaemon, terminalSessionStore } from "@renderer/domains/terminal";
import { getLastUsedExternalAppId, projectStore } from "@renderer/domains/workspace";
import {
  type WorkspaceSelectionState,
  getWorkspace,
  resolveWorkspaceProjectId,
  workspaceSelectionStore,
} from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { ACTIONS } from "@renderer/transport/host/events";
import { subscribeHostEvent } from "@renderer/transport/host/events";
import type { DesktopHostBridge } from "@shared/contracts/desktopBridge/desktopBridge";
import type { SessionSummary } from "@shared/contracts/generated/daemon";
import { type RefObject, useEffect, useRef } from "react";
import { useLocation, type useNavigate } from "react-router-dom";
import { isEditableActiveElement } from "../../ui/editableTarget";
import { parseWorkspaceSessionNavigationPath } from "./workspaceNavigation";

/** The command surface the workspace route needs to compose (Desktop 11 Phase 46). */
export type WorkspaceViewCommands = {
  activateWorkspace: WorkspaceSelectionState["activateWorkspace"];
  toggleLeftPaneVisibility: () => void;
  toggleRightPaneVisibility: () => void;
  deleteSelectedFileTreeEntry: () => void;
  undoFileTreeOperation: () => void;
  selectTab: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  listTerminalSessions: (params?: { includeExited?: boolean }) => Promise<SessionSummary[]>;
  setActiveWorkspace: (params: { workspaceId?: string }) => Promise<unknown>;
  openEntryInExternalApp: DesktopHostBridge["apps"]["openEntry"];
  refreshWorkspaceGitChanges: typeof refreshWorkspaceGitChanges;
  refreshProgressingLocalTaskCount: typeof refreshProgressingLocalTaskCount;
  refreshWorkspaceLists: () => Promise<void>;
};

/** Subscribes global app actions and routes them to workspace-level commands. */
export function useWorkspaceAppActions(input: {
  cmd: WorkspaceViewCommands;
  navigate: ReturnType<typeof useNavigate>;
}) {
  const { cmd, navigate } = input;
  const location = useLocation();
  const isWorkspaceRouteRef = useRef(location.pathname === "/");
  isWorkspaceRouteRef.current = location.pathname === "/";

  useEffect(() => {
    return subscribeHostEvent("app.action", (payload) => {
      if (payload.action !== ACTIONS.NAVIGATE && popupStore.getState().popupCount > 0) {
        return;
      }

      if (payload.action !== ACTIONS.NAVIGATE && !isWorkspaceRouteRef.current) {
        return;
      }

      if (payload.action === ACTIONS.NAVIGATE) {
        const targetPath = payload.path.trim();
        if (!targetPath) {
          return;
        }
        const { workspaceId, sessionId, tabId } = parseWorkspaceSessionNavigationPath(targetPath);
        if (workspaceId) {
          const workspace = getWorkspace(workspaceId);
          cmd.activateWorkspace({
            workspaceId,
            projectId: workspace ? resolveWorkspaceProjectId(workspace) : undefined,
          });

          if (tabId) {
            const tab = tabStore.getState().tabs.find((item) => item.workspaceId === workspaceId && item.id === tabId);
            if (tab) {
              cmd.selectTab(tab.id);
            }
          }
        }

        navigate(targetPath);
        return;
      }

      if (payload.action === ACTIONS.CLOSE_TAB) {
        const selectedTabId = tabStore.getState().selectedTabId;
        if (selectedTabId) {
          cmd.closeTab(selectedTabId);
        }
        return;
      }

      if (payload.action === ACTIONS.OPEN_TERMINAL_TAB) {
        const workspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
        if (!workspaceId) {
          return;
        }

        terminalSessionStore.getState().open({ workspaceId, title: "Terminal" });
        return;
      }

      if (payload.action === ACTIONS.OPEN_BROWSER_TAB) {
        const workspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
        if (!workspaceId) {
          return;
        }

        openBrowser({ workspaceId });
        return;
      }

      if (payload.action === ACTIONS.OPEN_AGENT_CHAT_TAB) {
        const workspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
        const selectedWorkspace = getWorkspace(workspaceId);
        if (!workspaceId) {
          return;
        }

        agentSessionStore.getState().open({ workspaceId, cwd: selectedWorkspace?.localPath ?? "" });
        return;
      }

      if (payload.action === ACTIONS.TOGGLE_LEFT_PANE) {
        cmd.toggleLeftPaneVisibility();
        return;
      }

      if (payload.action === ACTIONS.TOGGLE_RIGHT_PANE) {
        cmd.toggleRightPaneVisibility();
        return;
      }

      if (payload.action === ACTIONS.WORKSPACE_OPEN_SELECTED_IN_EXTERNAL_APP) {
        const selectedWorkspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
        if (!selectedWorkspaceId) {
          return;
        }
        const selectedWorkspace = getWorkspace(selectedWorkspaceId);
        if (!selectedWorkspace?.localPath) {
          return;
        }

        void cmd.openEntryInExternalApp({
          workspaceWorktreePath: selectedWorkspace.localPath,
          appId: getLastUsedExternalAppId() ?? SYSTEM_FILE_MANAGER_APP_ID,
        });
        return;
      }

      if (isEditableActiveElement()) {
        return;
      }

      if (payload.action === ACTIONS.FILE_DELETE) {
        cmd.deleteSelectedFileTreeEntry();
        return;
      }

      if (payload.action === ACTIONS.FILE_UNDO) {
        cmd.undoFileTreeOperation();
        return;
      }
    });
  }, [cmd, navigate]);
}

/** Loads workspace data and brings back the terminal and agent chat sessions the daemon still runs. */
export function useWorkspaceBootstrap(input: {
  cmd: WorkspaceViewCommands;
  selectedOrganizationId: string | undefined;
}) {
  const { cmd, selectedOrganizationId } = input;

  useEffect(() => {
    if (!selectedOrganizationId?.trim()) {
      return;
    }

    let disposed = false;

    const loadWorkspaceData = async () => {
      await cmd.refreshWorkspaceLists();
      if (disposed) {
        return;
      }
      await cmd.refreshProgressingLocalTaskCount();
      if (disposed) {
        return;
      }

      await restoreTerminalSessionsFromDaemon(() => cmd.listTerminalSessions({ includeExited: false }));
      await restoreAgentChatSessionsFromDaemon(() => daemonClient.call("pi.listActiveSessions"));
    };

    void loadWorkspaceData();

    return () => {
      disposed = true;
    };
  }, [cmd, selectedOrganizationId]);
}

/** Returns to the workspace pane when the selected organization changes to another one. */
export function useCloseOverlayOnOrganizationChange(
  selectedOrganizationId: string | undefined,
  closeOverlay: () => void,
) {
  const previousOrganizationIdRef = useRef(selectedOrganizationId);
  useEffect(() => {
    const previous = previousOrganizationIdRef.current;
    previousOrganizationIdRef.current = selectedOrganizationId;
    if (previous && previous !== selectedOrganizationId) closeOverlay();
  }, [closeOverlay, selectedOrganizationId]);
}

/** Observes one container element and reports its width whenever it changes. */
export function useElementWidthObserver(input: {
  elementRef: RefObject<HTMLDivElement | null>;
  onWidthChange: (width: number) => void;
}) {
  const { elementRef, onWidthChange } = input;

  useEffect(() => {
    const root = elementRef.current;
    if (!root) {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const [entry] = entries;
      if (!entry) {
        return;
      }
      onWidthChange(Math.max(0, entry.contentRect.width));
    });

    observer.observe(root);
    return () => {
      observer.disconnect();
    };
  }, [elementRef, onWidthChange]);
}

/** Refreshes selected workspace git changes with queued re-run protection. */
export function useWorkspaceGitRefreshQueue(input: {
  cmd: WorkspaceViewCommands;
  selectedWorkspaceId: string;
  selectedWorkspaceWorktreePath: string | undefined;
  workspaceGitRefreshVersion: number;
}) {
  const { cmd, selectedWorkspaceId, selectedWorkspaceWorktreePath, workspaceGitRefreshVersion } = input;

  useEffect(() => {
    if (!selectedWorkspaceId || !selectedWorkspaceWorktreePath) {
      return;
    }

    void workspaceGitRefreshVersion;

    let cancelled = false;
    let inFlight = false;
    let queued = false;

    const refreshWorkspaceGitChangesNow = async () => {
      if (cancelled || inFlight) {
        queued = true;
        return;
      }

      inFlight = true;

      try {
        await cmd.refreshWorkspaceGitChanges(selectedWorkspaceId);
      } finally {
        inFlight = false;
        if (queued) {
          queued = false;
          void refreshWorkspaceGitChangesNow();
        }
      }
    };

    void refreshWorkspaceGitChangesNow();

    return () => {
      cancelled = true;
    };
  }, [cmd, selectedWorkspaceId, selectedWorkspaceWorktreePath, workspaceGitRefreshVersion]);
}
