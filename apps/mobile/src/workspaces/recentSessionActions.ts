import { getAgentSessionErrorReason } from "@yishan-io/core/daemon";
import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";

import { queryClient } from "@/queryClient";
import { ClaudeSessionInUseError } from "@/workspaces/errors";
import { recentChatsQueryOptions, terminalSessionsQueryOptions, ysSessionsQueryOptions } from "@/workspaces/queries";
import type { RecentChat } from "@/workspaces/recentSessions";
import { claudeOpenIn, showStartedTab, startChat, startClaudeTerminal } from "@/workspaces/tabActions";
import { openSession } from "@/workspaces/workspaceActions";

/**
 * Opens a past chat as a tab: the tab that has it open, on the phone or the desktop, or else a new one that
 * continues it. What is open is read from the computer first, so a chat opened there a moment ago is not started twice.
 */
export async function openRecentChat(nodeId: string, workspace: WorkspaceRecord, chat: RecentChat): Promise<void> {
  const openChats = await queryClient.fetchQuery({ ...ysSessionsQueryOptions(nodeId), staleTime: 0 });
  const openChat = openChats.find((session) => session.sessionId === chat.sessionId);
  if (openChat) {
    await openSession(nodeId, openChat.workspaceId, openChat.key);
    return;
  }
  if (chat.kind === "ys") {
    await showStartedTab(nodeId, workspace, await continueChat(workspace, chat));
    return;
  }
  if (await showRunningClaude(nodeId, workspace, chat.sessionId)) return;
  const isChat = (await claudeOpenIn()) === "chat";
  const key = isChat
    ? await continueChat(workspace, chat)
    : await startClaudeTerminal(workspace, { resume: chat.sessionId });
  await showStartedTab(nodeId, workspace, key);
}

/** Continues the stored session; one another client opened meanwhile is the same chat, so its tab is as good. */
async function continueChat(workspace: WorkspaceRecord, chat: RecentChat): Promise<string> {
  try {
    return await startChat(workspace, chat.kind, chat.sessionId);
  } catch (error) {
    if (getAgentSessionErrorReason(error) === "SESSION_EXISTS") return `ys:${chat.sessionId}`;
    throw error;
  }
}

/**
 * Shows the terminal that runs the Claude Code session now; false when none does. A session that runs where the
 * phone cannot show it is refused: two Claude Code processes must never write one session.
 */
async function showRunningClaude(nodeId: string, workspace: WorkspaceRecord, sessionId: string): Promise<boolean> {
  const [recent, terminals] = await Promise.all([
    queryClient.fetchQuery({ ...recentChatsQueryOptions(nodeId, workspace.localPath), staleTime: 0 }),
    queryClient.fetchQuery({ ...terminalSessionsQueryOptions(nodeId), staleTime: 0 }),
  ]);
  const current = recent.find((chat) => chat.kind === "claude" && chat.sessionId === sessionId);
  if (!current?.isRunning) return false;
  const terminal = terminals.find((session) => session.sessionId === current.terminalId);
  if (!terminal) throw new ClaudeSessionInUseError();
  await openSession(nodeId, terminal.workspaceId, terminal.key);
  return true;
}
