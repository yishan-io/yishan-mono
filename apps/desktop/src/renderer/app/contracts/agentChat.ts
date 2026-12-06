import { createContext, useContext } from "react";

/** An attachment another Domain sends to an agent chat's composer. */
export type AgentChatAttachment =
  | { kind: "element"; label: string; content: string }
  | { kind: "image"; name: string; mimeType: string; data: string };

export type AttachToAgentChatInput = {
  workspaceId: string;
  /** Working directory for a chat that has to be opened. */
  cwd: string;
  attachments: AgentChatAttachment[];
};

/**
 * Lets a Domain put attachments into the composer of a workspace's agent chat
 * (the browser sends a picked page element); App provides the agent Domain's
 * implementation.
 */
export type AgentChatComposer = {
  /** Returns the session id of the chat that took the attachments. */
  attach: (input: AttachToAgentChatInput) => string;
};

export const AgentChatComposerContext = createContext<AgentChatComposer>({
  attach: () => {
    throw new Error("No agent chat is available");
  },
});

/** The agent chat composer App provides. */
export function useAgentChatComposer(): AgentChatComposer {
  return useContext(AgentChatComposerContext);
}
