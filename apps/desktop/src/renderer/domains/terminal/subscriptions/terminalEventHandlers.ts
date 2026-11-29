import { clearTerminalAgentStatus } from "@renderer/domains/agent";
import { isDesktopAgentKind } from "@renderer/domains/agent";
import { setTerminalTabAgentKind } from "@renderer/domains/workbench";
/**
 * Terminal event handlers — owns the terminal session changes (tab reconcile
 * via the reconciler) and terminal agent changes (agent-kind metadata).
 */
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/events";
import { getTerminalRpc } from "../daemon/daemonTerminalClient";
import { reconcileTerminalSessionChanged } from "./terminalSessionTabReconciler";

export type TerminalEventDependencies = {
  /** The daemon event source; tests pass a fake one. */
  subscribe?: SubscribeDaemonEvent;
  closeTerminalSession?: (sessionId: string) => Promise<void>;
};

export const DEFAULT_TERMINAL_EVENT_DEPENDENCIES: TerminalEventDependencies = {
  subscribe: subscribeDaemonEvent,
  closeTerminalSession: async (sessionId) => {
    const terminalRpc = await getTerminalRpc();
    await terminalRpc.closeSession({ sessionId });
  },
};

/**
 * Starts terminal event handlers with default deps.
 */
export function startTerminalEventHandlers() {
  return createTerminalEventHandlers(DEFAULT_TERMINAL_EVENT_DEPENDENCIES)();
}

/**
 * Creates one terminal event handler factory. Returns `start()` which
 * subscribes to terminal events and returns a teardown.
 */
export function createTerminalEventHandlers(dependencies: TerminalEventDependencies) {
  const resolvedDependencies = {
    ...DEFAULT_TERMINAL_EVENT_DEPENDENCIES,
    ...dependencies,
  } satisfies TerminalEventDependencies;
  return function startTerminalEventHandlers() {
    const subscribe = resolvedDependencies.subscribe ?? subscribeDaemonEvent;
    const unsubscribeTerminalSessionChanged = subscribe("terminal.session.changed", (payload) => {
      reconcileTerminalSessionChanged(payload, {
        closeTerminalSession: resolvedDependencies.closeTerminalSession,
        clearTerminalAgentStatus,
      });
    });
    const unsubscribeTerminalAgentChanged = subscribe("terminal.agent.changed", (payload) => {
      const tabId = payload.tabId.trim();
      if (!tabId) {
        return;
      }
      const agentKind = isDesktopAgentKind(payload.agent) ? payload.agent : undefined;
      setTerminalTabAgentKind(tabId, agentKind);
    });

    return () => {
      unsubscribeTerminalSessionChanged();
      unsubscribeTerminalAgentChanged();
    };
  };
}
