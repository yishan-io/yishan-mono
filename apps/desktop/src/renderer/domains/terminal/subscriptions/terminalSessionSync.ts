import { subscribeClosedWorkspaces } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { terminalQueries } from "../queries/terminalQueries";
import { disposeTerminal, reconnectTerminals } from "../runtime/terminals";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { applySessionChange, loadTerminalSessions, showWaitingSessions, toAgentKind } from "./daemonSessions";

/** Keeps terminal sessions in step with the daemon and the workspace list, and terminals with their sessions. */
export function startTerminalSessionSync(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  let wasDisconnected = false;
  const stops = [
    subscribe("terminal.session.changed", (change) => {
      applySessionChange(change);
      void rendererQueryClient.invalidateQueries({ queryKey: terminalQueries.sessions().queryKey });
    }),
    subscribe("terminal.detectedPorts.changed", ({ ports }) => {
      rendererQueryClient.setQueryData(terminalQueries.ports().queryKey, ports);
    }),
    subscribe("terminal.agent.changed", ({ tabId, agent }) => {
      terminalSessionStore.getState().update(tabId.trim(), { agentKind: toAgentKind(agent) });
    }),
    // What changed while there was no connection was not reported.
    daemonClient.subscribeConnectionStatus((status) => {
      if (status === "disconnected") wasDisconnected = true;
      if (status !== "connected") return;
      void rendererQueryClient.invalidateQueries({ queryKey: terminalQueries.key });
      // Sessions that ended meanwhile go away first; the others connect again.
      if (wasDisconnected) void loadTerminalSessions().then(reconnectTerminals);
      wasDisconnected = false;
    }),
    // The daemon stops the shells itself.
    subscribeClosedWorkspaces((closed) => {
      const { sessions, remove } = terminalSessionStore.getState();
      for (const session of Object.values(sessions)) {
        if (closed.has(session.workspaceId)) remove(session.id);
      }
    }),
    // A session started in a workspace that was not listed yet shows once it is.
    rendererQueryClient
      .getQueryCache()
      .subscribe(showWaitingSessions),
    terminalSessionStore.subscribe((state, previous) => {
      if (state.sessions === previous.sessions) return;
      for (const id of Object.keys(previous.sessions)) {
        if (!(id in state.sessions)) disposeTerminal(id);
      }
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
