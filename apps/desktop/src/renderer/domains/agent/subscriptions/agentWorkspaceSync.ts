import { subscribeClosedWorkspaces } from "@renderer/domains/workspace";
import { releaseAgentSession } from "../runtime/agentSessions";
import { agentSessionStore } from "../state/agentSessionStore";

/** Drops the agent chats of closed workspaces. The daemon stops the Pi processes itself. */
export function startAgentWorkspaceSync(): () => void {
  return subscribeClosedWorkspaces((closed) => {
    for (const session of Object.values(agentSessionStore.getState().sessions)) {
      if (closed.has(session.workspaceId)) releaseAgentSession(session.id);
    }
  });
}
