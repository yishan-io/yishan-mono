/**
 * Terminal event handlers: daemon session changes and agent changes update
 * the terminal sessions (terminalSessionStore); tabs follow the sessions.
 */
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/daemonEvents";
import { isAgentKind } from "@yishan-io/core";
import { closeDaemonTerminalSession } from "../daemon/daemonTerminalClient";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { reconcileTerminalSessionChanged } from "./terminalSessionTabReconciler";
import { startTerminalWorkspaceSync } from "./terminalWorkspaceSync";

export type TerminalEventDependencies = {
  /** The daemon event source; tests pass a fake one. */
  subscribe?: SubscribeDaemonEvent;
  closeTerminalSession?: (sessionId: string) => Promise<void>;
};

export const DEFAULT_TERMINAL_EVENT_DEPENDENCIES: TerminalEventDependencies = {
  subscribe: subscribeDaemonEvent,
  closeTerminalSession: async (sessionId) => {
    await closeDaemonTerminalSession({ sessionId });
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
      });
    });
    const unsubscribeTerminalAgentChanged = subscribe("terminal.agent.changed", (payload) => {
      const tabId = payload.tabId.trim();
      if (!tabId) {
        return;
      }
      const agentKind = isAgentKind(payload.agent) ? payload.agent : undefined;
      terminalSessionStore.getState().update(tabId, { agentKind });
    });

    const stopWorkspaceSync = startTerminalWorkspaceSync();
    return () => {
      unsubscribeTerminalSessionChanged();
      unsubscribeTerminalAgentChanged();
      stopWorkspaceSync();
    };
  };
}
