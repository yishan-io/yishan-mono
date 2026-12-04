import type { AgentMessage } from "./agentChatTypes";

/** The text of a message without its thinking and tool calls. */
export function getMessageText(content: AgentMessage["content"]): string {
  if (typeof content === "string") return content;
  return content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
}
