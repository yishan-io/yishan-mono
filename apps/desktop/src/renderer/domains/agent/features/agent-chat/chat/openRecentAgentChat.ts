import type { ClaudeOpenIn } from "@yishan-io/core";
import { openClaudeCode } from "../../../openClaudeCode";
import type { RecentAgentChat } from "../../../queries/sessionQueries";
import { agentSessionStore } from "../../../state/agentSessionStore";

type OpenRecentAgentChatInput = {
  chat: RecentAgentChat;
  workspaceId: string;
  cwd: string;
  title: string;
  /** Where a Claude Code session opens; omitted for the user's setting. */
  openIn?: ClaudeOpenIn;
};

/** Reopens a past chat: a Yishan agent chat in a chat tab, a Claude Code session as the user chose (or `openIn`). */
export function openRecentAgentChat({ chat, workspaceId, cwd, title, openIn }: OpenRecentAgentChatInput): void {
  if (chat.agentKind === "claude") {
    void openClaudeCode({ workspaceId, cwd, title, sessionId: chat.sessionId, ...(openIn ? { openIn } : {}) });
    return;
  }
  agentSessionStore.getState().open({ workspaceId, title, cwd, sessionId: chat.sessionId });
}
