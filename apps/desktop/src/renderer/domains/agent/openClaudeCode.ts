import { getPreference } from "@renderer/domains/preferences";
import { terminalSessionStore } from "@renderer/domains/terminal";
import type { ClaudeOpenIn } from "@yishan-io/core";
import { claudePreference } from "./queries/claudePreference";
import { getAgentChatBackend } from "./runtime/agentChatBackend";
import { agentChatStore } from "./state/agentChatStore";
import { agentSessionStore } from "./state/agentSessionStore";
import { clearAgentStatus } from "./state/agentStatus";

type OpenClaudeCodeInput = {
  workspaceId: string;
  cwd: string;
  title: string;
  /** A Claude Code session to continue; omitted for a new one. */
  sessionId?: string;
  /** Where to open it; omitted for the user's setting. */
  openIn?: ClaudeOpenIn;
};

/** Opens Claude Code as the user chose: a chat (mode B), or `claude` in a terminal tab (mode A). */
export async function openClaudeCode(input: OpenClaudeCodeInput): Promise<void> {
  const openIn = input.openIn ?? (await getPreference(claudePreference)).openIn;
  if (openIn === "terminal") {
    openClaudeTerminal(input);
    return;
  }
  const { workspaceId, cwd, title, sessionId } = input;
  agentSessionStore.getState().open({ workspaceId, cwd, title, agent: "claude", ...(sessionId ? { sessionId } : {}) });
}

/**
 * Continues a Claude chat in a terminal tab: the chat's `claude` process stops first, so one process at a time
 * writes the session; then `claude --resume` takes it over. A chat with nothing said yet has no session to
 * resume, so the terminal starts a new one.
 */
export async function openClaudeChatInTerminal(id: string): Promise<void> {
  const session = agentSessionStore.getState().sessions[id];
  if (!session || session.agent !== "claude") return;
  const hasTranscript = (agentChatStore.getState().sessionsByTabId[id]?.messages.length ?? 0) > 0;
  await getAgentChatBackend(id)
    .stop(id)
    .catch(() => {});
  clearAgentStatus(id);
  agentSessionStore.getState().remove(id);
  openClaudeTerminal({
    workspaceId: session.workspaceId,
    title: session.title,
    ...(hasTranscript ? { sessionId: id } : {}),
  });
}

function openClaudeTerminal({
  workspaceId,
  title,
  sessionId,
}: {
  workspaceId: string;
  title: string;
  sessionId?: string;
}) {
  const launchCommand = sessionId ? `claude --resume ${sessionId}` : "claude";
  terminalSessionStore.getState().open({ workspaceId, title, launchCommand, agentKind: "claude" });
}
