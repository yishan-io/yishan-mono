import type { AgentContentBlock, AgentMessage } from "./types";

// ─── Budget constants ─────────────────────────────────────────────────────────

/** Maximum UTF-8 bytes for any single display message (truncation notice included). */
export const PER_MESSAGE_UTF8_BYTES = 65536; // 64 KiB

/** Maximum depth for bounded recursive normalization of details/arguments objects. */
export const MAX_DETAILS_DEPTH = 5;

/** Maximum item count for bounded recursive normalization of details/arguments objects. */
export const MAX_DETAILS_ITEMS = 100;

/** Maximum UTF-8 bytes for any single string within details/arguments. */
export const MAX_DETAILS_STRING_UTF8_BYTES = 4096;

/** Maximum aggregate UTF-8 bytes retained per tab transcript. */
export const MAX_PER_TAB_AGGREGATE_UTF8_BYTES = 8 * 1024 * 1024; // 8 MiB

/** Maximum child subagent transcripts per parent tab. */
export const MAX_SUBAGENT_CHILDREN = 20;

/** Maximum messages retained per child subagent transcript. */
export const MAX_SUBAGENT_MESSAGES_PER_CHILD = 100;

/** Maximum aggregate UTF-8 bytes across all child subagent transcripts per parent tab. */
export const MAX_SUBAGENT_AGGREGATE_UTF8_BYTES = 2 * 1024 * 1024; // 2 MiB

// ─── Byte accounting ──────────────────────────────────────────────────────────

const sharedEncoder = new TextEncoder();

const bytesByMessage = new WeakMap<AgentMessage, number>();

/** Counts the UTF-8 bytes of the text in a message. Messages never change, so each is counted once. */
export function countMessageUtf8Bytes(message: AgentMessage): number {
  const known = bytesByMessage.get(message);
  if (known !== undefined) return known;

  const bytes = getTexts(message).reduce((sum, text) => sum + countBytes(text), 0);
  bytesByMessage.set(message, bytes);
  return bytes;
}

function countBytes(text: string | undefined): number {
  return text ? sharedEncoder.encode(text).length : 0;
}

function getTexts({ content, details, ...message }: AgentMessage): (string | undefined)[] {
  const blocks = typeof content === "string" ? [content] : content.flatMap(getBlockTexts);
  const { errorMessage, stopReason, customType, toolName, toolCallId } = message;
  const fields = [errorMessage, stopReason, customType, toolName, toolCallId];
  return [...blocks, ...fields, details && JSON.stringify(details)];
}

function getBlockTexts(block: AgentContentBlock): string[] {
  if (block.type === "text") return [block.text];
  if (block.type === "toolCall") return [JSON.stringify(block.arguments)];

  const { thinking, thinkingSignature: signature } = block;
  if (typeof signature === "string") return [thinking, signature];
  return [thinking, ...(signature?.summary?.map((item) => item.text) ?? [])];
}
