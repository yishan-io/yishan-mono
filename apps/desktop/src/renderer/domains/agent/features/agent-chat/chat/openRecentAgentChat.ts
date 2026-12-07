import { terminalSessionStore } from "@renderer/domains/terminal";
import type { RecentAgentChat } from "../../../queries/sessionQueries";
import { agentSessionStore } from "../../../state/agentSessionStore";

type OpenRecentAgentChatInput = {
  chat: RecentAgentChat;
  workspaceId: string;
  cwd: string;
  title: string;
};

/** Reopens a past chat: a Yishan agent chat in a chat tab, a Claude Code session in a terminal. */
export function openRecentAgentChat({ chat, workspaceId, cwd, title }: OpenRecentAgentChatInput): void {
  if (chat.agentKind === "claude") {
    terminalSessionStore
      .getState()
      .open({ workspaceId, title, launchCommand: `claude --resume ${chat.sessionId}`, agentKind: "claude" });
    return;
  }
  agentSessionStore.getState().open({ workspaceId, title, cwd, sessionId: chat.sessionId });
}
