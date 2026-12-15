import { getWorkspaces } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { type AgentSession, DEFAULT_AGENT_CHAT_TITLE, agentSessionStore } from "../state/agentSessionStore";

type ActiveAgentChat = Pick<AgentSession, "workspaceId" | "cwd" | "readOnly"> & { sessionId: string; agent: string };

/**
 * The chats the daemon holds open. Child sessions belong to their parent chat,
 * and scheduled job runs to their job (shown from the run): both are left out.
 */
async function listActiveAgentChats(): Promise<ActiveAgentChat[]> {
  const { sessions } = await daemonClient.call("agentSession.listActive");
  return sessions.filter((session) => !session.parentSessionId && !session.scheduled);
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
      workspaceId: workspace.id,
      cwd: daemonSession.cwd || workspace.localPath,
      // The chat names itself again when it attaches to the session.
      title: DEFAULT_AGENT_CHAT_TITLE,
      ...(daemonSession.agent === "claude" ? { agent: "claude" as const } : {}),
      ...(daemonSession.readOnly ? { readOnly: true } : {}),
      view: "full",
      status: "live",
    });
  }
}
