import type { AgentContentBlock } from "../agentChatTypes";
import { isRecord } from "../piPayload";
import type { ThinkingDisplay } from "./types";

type ThinkingContent = Extract<AgentContentBlock, { type: "thinking" }>;

/** Turns a thinking block into what is shown, with the summary that some models put in its signature. */
export function buildThinking(block: ThinkingContent, key: string, isStreaming: boolean): ThinkingDisplay {
  const summary = getSummary(block.thinkingSignature);
  const body = normalizeText(block.thinking);
  return {
    kind: "thinking",
    key,
    text: block.thinking,
    summary: summary?.replaceAll("**", "") ?? null,
    hasDetails: body !== "" && (summary === null || body !== normalizeText(summary)),
    isStreaming,
  };
}

function getSummary(signature: ThinkingContent["thinkingSignature"]): string | null {
  const parsed = typeof signature === "string" ? parseJson(signature) : signature;
  if (!isRecord(parsed) || !Array.isArray(parsed.summary)) return null;

  const texts = parsed.summary.flatMap((item: unknown) =>
    isRecord(item) && typeof item.text === "string" && item.text.trim() ? [item.text.trim()] : [],
  );
  return texts.join(", ") || null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function normalizeText(text: string): string {
  return text
    .replace(/[,*_`#>\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
