import { getWorkspaces } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import type { DaemonEventPayload } from "@shared/contracts/daemonEvents";
import type { SessionSummary } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import { type AgentKind, isAgentKind } from "@yishan-io/core";
import { stopSession } from "../mutations/terminalMutations";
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

/**
 * Brings the shown sessions in line with those the daemon runs: one that ended goes away, and one in a
 * known workspace that is not shown yet appears. A session that is being started has no daemon id and stays.
 */
export async function loadTerminalSessions(): Promise<void> {
  if (getWorkspaces().length === 0) return;

  // The listing says nothing about a session started after it was asked for.
  const shown = Object.values(terminalSessionStore.getState().sessions).filter((session) => session.daemonSessionId);
  let listed: SessionSummary[];
  try {
    listed = await daemonClient.call("terminal.listSessions", { includeExited: false });
  } catch (error) {
    console.warn("[terminal] Failed to load sessions", getErrorMessage(error));
    return;
  }

  const running = listed.filter((session) => session.status === "running");
  const runningIds = new Set(running.map((session) => session.sessionId));
  const { remove, add } = terminalSessionStore.getState();
  for (const { id, daemonSessionId } of shown) {
    if (daemonSessionId && !runningIds.has(daemonSessionId)) remove(id);
  }

  for (const session of running) {
    if (!isKnownWorkspace(session.workspaceId) || findSessionByDaemonId(session.sessionId)) continue;
    const restored = toTerminalSession(session);
    if (!terminalSessionStore.getState().sessions[restored.id]) add(restored);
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
    void stopSession(change.sessionId).catch((error) => {
      console.warn("[terminal] Failed to end a session whose tab is closed", change.sessionId, getErrorMessage(error));
    });
    return;
  }

  if (shown) {
    // An empty title or agent is not news.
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
