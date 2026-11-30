import { type DesktopAgentKind, isDesktopAgentKind } from "@renderer/domains/agent";
import { getWorkspaces } from "@renderer/domains/workspace";
import { generateId } from "@shared/ids/generateId";
import type { TerminalSessionSummary } from "../daemon/terminalWireTypes";
import { DEFAULT_TERMINAL_TITLE, findSessionByDaemonId, terminalSessionStore } from "../state/terminalSessionStore";

/**
 * Brings back the terminal sessions the daemon still runs: each running
 * session of a known workspace that the renderer does not show yet becomes a
 * terminal session again, under the id it was started with (so agent and
 * notification events keep matching it). The daemon is the source of truth;
 * nothing is read from local storage.
 */
export async function restoreTerminalSessionsFromDaemon(
  listTerminalSessions: () => Promise<TerminalSessionSummary[]>,
): Promise<void> {
  const workspaceIds = new Set(getWorkspaces().map((workspace) => workspace.id));
  if (workspaceIds.size === 0) return;

  let daemonSessions: TerminalSessionSummary[];
  try {
    daemonSessions = await listTerminalSessions();
  } catch {
    return;
  }

  const store = terminalSessionStore.getState();
  for (const daemonSession of daemonSessions) {
    if (daemonSession.status !== "running" || !workspaceIds.has(daemonSession.workspaceId)) continue;
    if (findSessionByDaemonId(daemonSession.sessionId)) continue;
    const id = daemonSession.tabId?.trim() || generateId();
    if (store.sessions[id]) continue;
    store.add({
      id,
      workspaceId: daemonSession.workspaceId,
      daemonSessionId: daemonSession.sessionId,
      paneId: daemonSession.paneId?.trim() || undefined,
      title: daemonSession.title?.trim() || DEFAULT_TERMINAL_TITLE,
      agentKind: toAgentKind(daemonSession.agentKind),
    });
  }
}

function toAgentKind(value: string | undefined): DesktopAgentKind | undefined {
  const kind = value?.trim();
  return kind && isDesktopAgentKind(kind) ? kind : undefined;
}
