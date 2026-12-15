import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { isLiveChat, pickAgentChat } from "../../attachToAgentChat";
import { type AgentSession, agentSessionStore } from "../../state/agentSessionStore";

export type AskedChat = {
  /** The workspace's live chats, in the order they were opened. */
  chats: AgentSession[];
  /** The chat a question goes to: the one chosen, else the one used last; none without a chat. */
  asked: AgentSession | undefined;
};

/** The chats of a workspace a diff question can go to, and the one it goes to now. */
export function useAskedChat(workspaceId: string, chosenSessionId: string | undefined): AskedChat {
  const sessions = agentSessionStore((state) => state.sessions);
  const { viewedSessionIds, lastViewedAt } = agentSessionStore(
    useShallow((state) => ({ viewedSessionIds: state.viewedSessionIds, lastViewedAt: state.lastViewedAt })),
  );
  return useMemo(() => {
    const chats = Object.values(sessions).filter(
      (session) => session.workspaceId === workspaceId && isLiveChat(session),
    );
    const chosen = chats.find((chat) => chat.id === chosenSessionId);
    return { chats, asked: chosen ?? pickAgentChat({ sessions, viewedSessionIds, lastViewedAt }, workspaceId) };
  }, [sessions, viewedSessionIds, lastViewedAt, workspaceId, chosenSessionId]);
}
