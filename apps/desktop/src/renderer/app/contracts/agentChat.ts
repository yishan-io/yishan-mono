import { createContext, useContext } from "react";

/** An attachment another Domain sends to an agent chat's composer. */
export type AgentChatAttachment =
  | { kind: "element"; label: string; content: string }
  | { kind: "image"; name: string; mimeType: string; data: string }
  /** Text for the agent, attached as pasted content. */
  | { kind: "text"; content: string };

export type AttachToAgentChatInput = {
  workspaceId: string;
  /** Working directory for a chat that has to be opened. */
  cwd: string;
  attachments: AgentChatAttachment[];
  /** The chat to prefer, when it is open; otherwise the workspace's chat is picked. */
  sessionId?: string;
};

export type AgentHandOffInput = {
  workspaceId: string;
  /** Working directory for a chat that has to be opened. */
  cwd: string;
  /** What the agent gets. */
  text: string;
  /** The terminal tab whose agent should get it, when that tab is still open. */
  tabId?: string;
  /** The agent chat that should get it, when that chat is open. */
  sessionId?: string;
};

/**
 * Lets a Domain put attachments into the composer of a workspace's agent chat
 * (the browser sends a picked page element) or hand text to an agent (the PR
 * pane sends review comments and failed checks); App provides the agent
 * Domain's implementation.
 */
export type AgentChatComposer = {
  /** Returns the session id of the chat that took the attachments. */
  attach: (input: AttachToAgentChatInput) => string;
  /**
   * Puts text into an agent's input without sending it, and shows that agent: the terminal tab's agent, else
   * the chat, else the workspace's chat. The person reads it and sends it.
   */
  handOff: (input: AgentHandOffInput) => void;
};

export const AgentChatComposerContext = createContext<AgentChatComposer>({
  attach: () => {
    throw new Error("No agent chat is available");
  },
  handOff: () => {
    throw new Error("No agent is available");
  },
});

/** The agent chat composer App provides. */
export function useAgentChatComposer(): AgentChatComposer {
  return useContext(AgentChatComposerContext);
}
