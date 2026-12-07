import type { AgentHandOffInput } from "@renderer/app/contracts/agentChat";
import { terminalSessionStore, writeTerminalInput } from "@renderer/domains/terminal";
import { attachToAgentChat } from "./attachToAgentChat";

/** Bracketed paste: the terminal's program takes the text as one paste, and no Enter sends it. */
const PASTE_START = "\u001b[200~";
const PASTE_END = "\u001b[201~";

/**
 * Puts text into an agent's input without sending it and shows that agent: the agent in the terminal tab, while
 * the tab is open; else the chat (see `attachToAgentChat`). The person reads it and sends it.
 */
export function handOffToAgent(input: AgentHandOffInput): void {
  const terminals = terminalSessionStore.getState();
  const tab = input.tabId ? terminals.sessions[input.tabId] : undefined;
  if (tab?.daemonSessionId && tab.workspaceId === input.workspaceId) {
    void writeTerminalInput({ sessionId: tab.daemonSessionId, data: `${PASTE_START}${input.text}${PASTE_END}` });
    terminals.update(tab.id, { shouldSelect: true });
    return;
  }

  attachToAgentChat({
    workspaceId: input.workspaceId,
    cwd: input.cwd,
    sessionId: input.sessionId,
    attachments: [{ kind: "text", content: input.text }],
  });
}
