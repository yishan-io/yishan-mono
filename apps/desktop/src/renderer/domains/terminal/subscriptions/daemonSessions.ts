import { getWorkspaces } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import type { DaemonEventPayload } from "@shared/contracts/daemonEvents";
import type { SessionSummary } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import { type AgentKind, isAgentKind } from "@yishan-io/core";
import { closeDaemonTerminalSession } from "../daemon/daemonTerminalClient";
import { takeClosedSession } from "../state/closedSessions";
import {
  DEFAULT_TERMINAL_TITLE,
  type TerminalSession,
  findSessionByDaemonId,
  terminalSessionStore,
} from "../state/terminalSessionStore";

/** What a listing and an event both say about a daemon session. */
type DaemonSession = Pick<SessionSummary, "sessionId" | "workspaceId" | "tabId" | "paneId" | "title" | "agentKind">;

/** A daemon session as the renderer shows it, under the id it was started with (agent events name that id). */
function toTerminalSession(session: DaemonSession): TerminalSession {
  return {
    id: session.tabId?.trim() || generateId(),
    workspaceId: session.workspaceId,
    daemonSessionId: session.sessionId,
    paneId: session.paneId?.trim() || undefined,
    title: session.title?.trim() || DEFAULT_TERMINAL_TITLE,
    agentKind: toAgentKind(session.agentKind),
  };
}

export function toAgentKind(value: string | undefined): AgentKind | undefined {
  const kind = value?.trim();
  return kind && isAgentKind(kind) ? kind : undefined;
}

const isKnownWorkspace = (id: string) => getWorkspaces().some((workspace) => workspace.id === id);

/** Shows the sessions the daemon still runs in known workspaces and the renderer does not show yet. */
export async function restoreTerminalSessions(): Promise<void> {
  if (getWorkspaces().length === 0) return;

  let running: SessionSummary[];
  try {
    running = await daemonClient.call("terminal.listSessions", { includeExited: false });
  } catch (error) {
    console.warn("[terminal] Failed to restore sessions", getErrorMessage(error));
    return;
  }

  const store = terminalSessionStore.getState();
  for (const session of running) {
    if (session.status !== "running" || !isKnownWorkspace(session.workspaceId)) continue;
    if (findSessionByDaemonId(session.sessionId)) continue;
    const restored = toTerminalSession(session);
    if (!store.sessions[restored.id]) store.add(restored);
  }
}

/** Follows one session the daemon started or ended. */
export function applySessionChange(change: DaemonEventPayload<"terminal.session.changed">): void {
  const store = terminalSessionStore.getState();
  const known = findSessionByDaemonId(change.sessionId);
  if (change.action !== "created") {
    if (known) store.remove(known.id);
    return;
  }

  const created = toTerminalSession(change);
  const shown = known ?? store.sessions[created.id];
  if (!known && takeClosedSession(created.id)) {
    void closeDaemonTerminalSession({ sessionId: change.sessionId }).catch((error) => {
      console.warn("[terminal] Failed to end a session whose tab is closed", change.sessionId, getErrorMessage(error));
    });
    return;
  }

  if (shown) {
    // The daemon's id wins (a stale one is from before a restart); an empty title or agent is not news.
    store.update(shown.id, {
      daemonSessionId: change.sessionId,
      ...(change.title?.trim() ? { title: created.title } : {}),
      ...(created.agentKind ? { agentKind: created.agentKind } : {}),
    });
    return;
  }

  // Started elsewhere (for example by the CLI): show it.
  if (isKnownWorkspace(change.workspaceId)) store.add({ ...created, shouldSelect: true });
}
