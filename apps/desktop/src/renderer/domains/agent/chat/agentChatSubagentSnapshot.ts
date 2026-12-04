import { MAX_SUBAGENT_MESSAGES_PER_CHILD } from "./agentChatBudget";
import { normalizeIncomingAgentMessage } from "./agentChatInboundMessage";
import type { AgentMessage } from "./agentChatTypes";
import { isRecord } from "./piPayload";
import { removeIncompleteAssociations } from "./transcript/associations";

/** Selects a safe raw suffix using identity headers before normalizing retained payloads. */
export function parseSubagentSnapshotMessages(rawMessages: unknown[]): AgentMessage[] {
  const suffixStart = Math.max(0, rawMessages.length - MAX_SUBAGENT_MESSAGES_PER_CHILD);
  // Position tokens never escape selection or replace incoming display IDs.
  const headers: AgentMessage[] = rawMessages.map((raw, index) => {
    const header: AgentMessage = { id: String(index), role: "user", content: "" };
    if (!isRecord(raw)) return header;
    if (raw.role === "assistant" && Array.isArray(raw.content)) {
      header.role = "assistant";
      header.content = raw.content.flatMap((block) =>
        isRecord(block) && block.type === "toolCall" && typeof block.id === "string"
          ? [{ type: "toolCall" as const, id: block.id, name: "", arguments: {} }]
          : [],
      );
    } else if (raw.role === "toolResult" && typeof raw.toolCallId === "string") {
      header.role = "toolResult";
      header.toolCallId = raw.toolCallId;
    }
    return header;
  });
  const selected = removeIncompleteAssociations(headers, suffixStart);
  return selected.flatMap((header) => {
    const normalized = normalizeIncomingAgentMessage(rawMessages[Number(header.id)]);
    return normalized ? [normalized] : [];
  });
}
