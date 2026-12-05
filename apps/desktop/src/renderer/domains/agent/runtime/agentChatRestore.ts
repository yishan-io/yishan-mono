import { getWorkspaces } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { type AgentSession, DEFAULT_AGENT_CHAT_TITLE, agentSessionStore } from "../state/agentSessionStore";

type ActiveAgentChat = Pick<AgentSession, "agent" | "workspaceId" | "cwd"> & { sessionId: string; title?: string };

/**
 * The chats the daemon holds open, of both agents. Child sessions of the Yishan
 * agent belong to their parent chat, and scheduled job runs to their job: both are left out. Fails only when neither
 * agent's list loads.
 */
async function listActiveAgentChats(): Promise<ActiveAgentChat[]> {
  const [pi, ys] = await Promise.allSettled([
    daemonClient.call("pi.listActiveSessions"),
    daemonClient.call("agentSession.listActive"),
  ]);
  if (pi.status === "rejected" && ys.status === "rejected") throw pi.reason;
  const chats: ActiveAgentChat[] = [];
  if (pi.status === "fulfilled") chats.push(...pi.value.map((session) => ({ ...session, agent: "pi" as const })));
  if (ys.status === "fulfilled") {
    for (const session of ys.value.sessions) {
      // A scheduled job's run is shown from the run, not as a chat.
      if (!session.parentSessionId && !session.scheduled) chats.push({ ...session, agent: "ys" });
    }
  }
  return chats;
}

/**
 * Brings back the agent chats the daemon still runs: each live session of a
 * known workspace that the renderer does not show yet becomes a chat again,
 * under its session id (so its views attach to the running session). The
 * daemon is the source of truth; nothing is read from local storage.
 */
export async function restoreAgentChatSessionsFromDaemon(): Promise<void> {
  const workspaces = new Map(getWorkspaces().map((workspace) => [workspace.id, workspace]));
  if (workspaces.size === 0) return;

  let daemonSessions: ActiveAgentChat[];
  try {
    daemonSessions = await listActiveAgentChats();
  } catch {
    return;
  }

  const store = agentSessionStore.getState();
  for (const daemonSession of daemonSessions) {
    const id = daemonSession.sessionId;
    const workspace = workspaces.get(daemonSession.workspaceId);
    if (!workspace || store.sessions[id]) continue;
    store.add({
      id,
      agent: daemonSession.agent,
      workspaceId: workspace.id,
      cwd: daemonSession.cwd || workspace.localPath,
      title: daemonSession.title || DEFAULT_AGENT_CHAT_TITLE,
      view: "full",
      status: "live",
    });
  }
}
