import type { AgentChatRuntime, AgentChatSessionView } from "@renderer/domains/workbench";
import { useEffect, useRef } from "react";
import { subscribeDaemonConnectionStatus } from "../../../../../domains/session";
import { getAgentChatBackend } from "../../../commands/agentChatBackend";

import { agentChatStore } from "../../../state/agentChatStore";

type UseAgentChatSessionLifecycleOptions = {
  tabId: string;
  workspaceId: string;
  cwd: string;
  sessionId?: string;
  sessionView: AgentChatSessionView;
  paneId?: string;
  subagentParentSessionId?: string;
  /** The tab's agent; absent means pi. */
  runtime?: AgentChatRuntime;
};

/**
 * Initializes an agent session and restores its daemon connection after
 * reconnects. React binding only — the session start and recovery races live
 * in AgentSessionRuntime via the AgentChatCommands surface.
 */
export function useAgentChatSessionLifecycle({
  tabId,
  workspaceId,
  cwd,
  sessionId,
  sessionView,
  paneId,
  subagentParentSessionId,
  runtime,
}: UseAgentChatSessionLifecycleOptions): void {
  const backend = getAgentChatBackend(runtime);
  const startupPaneIdRef = useRef<string | undefined>(paneId);
  const startupSessionIdRef = useRef<string | undefined>(sessionId);
  const isReadOnlySubagentDetail = sessionView === "subagent-detail";

  useEffect(() => {
    let isDisposed = false;

    void backend
      .start({
        tabId,
        workspaceId,
        cwd,
        sessionId: startupSessionIdRef.current,
        sessionView,
        paneId: startupPaneIdRef.current,
        subagentParentSessionId,
      })
      .then(() => {
        if (isDisposed) {
          return;
        }
      });

    return () => {
      isDisposed = true;
    };
  }, [backend, cwd, sessionView, subagentParentSessionId, tabId, workspaceId]);

  useEffect(() => {
    let hasObservedConnectedState = false;
    let shouldReattach = false;

    return subscribeDaemonConnectionStatus((status) => {
      if (status === "disconnected") {
        shouldReattach = true;
      } else if (status === "connected") {
        if (!hasObservedConnectedState) {
          hasObservedConnectedState = true;
        } else if (shouldReattach) {
          shouldReattach = false;
          const liveSessionId = agentChatStore.getState().sessionsByTabId[tabId]?.sessionId;
          if (!liveSessionId) return;

          // Subagent-detail tabs are read-only: they never own a daemon session
          // to reattach, and their transcript is re-streamed by the parent's
          // events, so there is nothing to recover here.
          if (isReadOnlySubagentDetail) {
            return;
          }

          // fire-and-forget: the connection-status subscription cannot await recovery.
          void backend.recoverAfterReconnect({
            tabId,
            workspaceId,
            cwd,
            sessionId: liveSessionId,
            sessionView,
            paneId: startupPaneIdRef.current,
          });
        }
      }
    });
  }, [backend, cwd, isReadOnlySubagentDetail, sessionView, tabId, workspaceId]);
}
