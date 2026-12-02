import { getWorkspaces } from "@renderer/domains/workspace";
import type { PiActiveSessionSummary } from "@shared/contracts/generated/daemon";
import { DEFAULT_AGENT_CHAT_TITLE, agentSessionStore } from "../state/agentSessionStore";

/**
 * Brings back the agent chats the daemon still runs: each live Pi session of a
 * known workspace that the renderer does not show yet becomes a chat again,
 * under its session id (so its views attach to the running process). The
 * daemon is the source of truth; nothing is read from local storage.
 */
export async function restoreAgentChatSessionsFromDaemon(
  listActivePiSessions: () => Promise<PiActiveSessionSummary[]>,
): Promise<void> {
  const workspaces = new Map(getWorkspaces().map((workspace) => [workspace.id, workspace]));
  if (workspaces.size === 0) return;

  let daemonSessions: PiActiveSessionSummary[];
  try {
    daemonSessions = await listActivePiSessions();
  } catch {
    return;
  }

  const store = agentSessionStore.getState();
  for (const daemonSession of daemonSessions) {
    const id = daemonSession.sessionId.trim();
    const workspace = workspaces.get(daemonSession.workspaceId);
    if (!id || !workspace || store.sessions[id]) continue;
    store.add({
      id,
      workspaceId: workspace.id,
      cwd: daemonSession.cwd?.trim() || workspace.localPath || "",
      title: daemonSession.title?.trim() || DEFAULT_AGENT_CHAT_TITLE,
      view: "full",
      status: "live",
    });
  }
}
