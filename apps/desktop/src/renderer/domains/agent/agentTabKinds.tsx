import type { TabKindDefinition } from "@renderer/app/contracts/tabs";
import { CliSpinner } from "@renderer/ui/components/CliSpinner";
import { LuMessageCircle } from "react-icons/lu";
import { closeAgentSession } from "./agentSessionFlows";
import { AgentChatView } from "./features/agent-chat/chat/AgentChatView";
import { agentChatStore } from "./state/agentChatStore";
import { type AgentSession, agentSessionStore } from "./state/agentSessionStore";

/** A chat's tab icon: a spinner while the agent works on a turn. */
function AgentChatTabIcon({ sessionId }: { sessionId: string }) {
  const running = agentChatStore((state) => state.sessionsByTabId[sessionId]?.state === "running");
  return running ? <CliSpinner fontSize={14} /> : <LuMessageCircle size={14} />;
}

function agentTabKind(kind: string, view: AgentSession["view"], focusTarget?: "agent-composer"): TabKindDefinition {
  return {
    kind,
    focusTarget,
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
    renderIcon: (tab) => <AgentChatTabIcon sessionId={tab.key} />,
    render: (key, shown) => <AgentChatView sessionId={key} isActive={shown.active} />,
    onClose: closeAgentSession,
    onRevealed: (key) => agentSessionStore.getState().update(key, { reveal: false }),
  };
}

/** Full agent chats as tabs: one tab per chat in the agent session store. */
export const agentChatTabKind = agentTabKind("agent-chat", "full", "agent-composer");

/** Sub-agent child sessions as read-only tabs next to their parent chat. */
export const agentSubagentTabKind = agentTabKind("agent-subagent", "subagent");
