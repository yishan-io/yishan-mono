import type { TabKind } from "@renderer/app/contracts/tabs";
import { AgentIcon } from "@renderer/ui/agent/AgentIcon";
import { YishanMark } from "@renderer/ui/agent/YishanMark";
import { CliSpinner } from "@renderer/ui/common/CliSpinner";
import { closeAgentSession } from "../../runtime/agentSessions";
import { agentChatStore } from "../../state/agentChatStore";
import { type AgentSession, agentSessionStore } from "../../state/agentSessionStore";
import { AgentChatView } from "./chat/AgentChatView";

/** A chat's tab icon: a spinner while the agent works on a turn; a Claude Code chat shows Claude's icon, a Yishan agent chat the two peaks. */
function AgentChatTabIcon({ sessionId }: { sessionId: string }) {
  const running = agentChatStore((state) => state.sessionsByTabId[sessionId]?.state === "running");
  const isClaude = agentSessionStore((state) => state.sessions[sessionId]?.agent === "claude");
  if (running) return <CliSpinner fontSize={14} />;
  return isClaude ? <AgentIcon agentKind="claude" context="tabMenu" decorative /> : <YishanMark size={14} />;
}

function agentTabKind(kind: string, view: AgentSession["view"], focusTarget?: "agent-composer"): TabKind {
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
          shouldSelect: session.shouldSelect,
        })),
    // A chat attaches to its session when its view mounts, so it stays mounted in the background.
    keepMounted: true,
    renderIcon: (tab) => <AgentChatTabIcon sessionId={tab.key} />,
    render: (key, shown) => <AgentChatView sessionId={key} isActive={shown.active} />,
    onClose: closeAgentSession,
    onRevealed: (key) => agentSessionStore.getState().update(key, { shouldSelect: false }),
  };
}

/** Full agent chats as tabs: one tab per chat in the agent session store. */
export const agentChatTabKind = agentTabKind("agent-chat", "full", "agent-composer");

/** Sub-agent child sessions as read-only tabs next to their parent chat. */
export const agentSubagentTabKind = agentTabKind("agent-subagent", "subagent");
