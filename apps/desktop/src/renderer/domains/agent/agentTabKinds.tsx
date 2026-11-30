import type { TabKindDefinition } from "@renderer/app/contracts/tabs";
import { closeAgentSession } from "./agentSessionFlows";
import { AgentChatView } from "./features/agent-chat/chat/AgentChatView";
import { type AgentSession, agentSessionStore } from "./state/agentSessionStore";

function agentTabKind(kind: string, view: AgentSession["view"]): TabKindDefinition {
  return {
    kind,
    subscribe: (listener) => agentSessionStore.subscribe(listener),
    getSessions: () =>
      Object.values(agentSessionStore.getState().sessions)
        .filter((session) => session.view === view)
        .map((session) => ({
          key: session.id,
          workspaceId: session.workspaceId,
          title: session.title,
          reveal: session.reveal,
        })),
    // A chat attaches to its Pi process when its view mounts, so it stays mounted in the background.
    keepMounted: true,
    render: (key, shown) => <AgentChatView sessionId={key} isActive={shown.active} />,
    onClose: closeAgentSession,
    onRevealed: (key) => agentSessionStore.getState().update(key, { reveal: false }),
  };
}

/** Full agent chats as tabs: one tab per chat in the agent session store. */
export const agentChatTabKind = agentTabKind("agent-chat", "full");

/** Sub-agent child sessions as read-only tabs next to their parent chat. */
export const agentSubagentTabKind = agentTabKind("agent-subagent", "subagent");
