import type { ToolCardModel } from "@yishan-io/core/agentChat";

const SUMMARY_KEYS = ["command", "path", "file_path", "filePath", "pattern", "url", "query", "description", "prompt"];
const MAX_LENGTH = 120;

/** One line that says what a tool call does: its command, path or query, else its first text argument. */
export function summarizeToolArguments(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  const record = args as Record<string, unknown>;
  const key = SUMMARY_KEYS.find((name) => typeof record[name] === "string" && record[name] !== "");
  const value = key ? record[key] : Object.values(record).find((entry) => typeof entry === "string" && entry !== "");
  return typeof value === "string" ? toOneLine(value) : "";
}

/** One line that says what a call acted on; Claude Code's own tools are described by their card's subject. */
export function summarizeToolCall({ renderer, toolCall }: Pick<ToolCardModel, "renderer" | "toolCall">): string {
  return renderer.kind === "claudeTool" ? toOneLine(renderer.subject) : summarizeToolArguments(toolCall.arguments);
}

function toOneLine(value: string): string {
  const line = value.replace(/\s+/g, " ").trim();
  return line.length > MAX_LENGTH ? `${line.slice(0, MAX_LENGTH - 1)}…` : line;
}
