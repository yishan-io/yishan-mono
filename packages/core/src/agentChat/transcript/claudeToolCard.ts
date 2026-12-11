import { isNonBlank, isRecord } from "../payload";
import type { ClaudeToolRenderer, ResultDisplay } from "./types";

type ClaudeToolName = ClaudeToolRenderer["tool"];

/** The argument that says what a call is about, and the one with the rest of it. */
const CLAUDE_TOOL_ARGUMENTS: Readonly<Record<ClaudeToolName, { subject: string; detail?: string }>> = {
  TaskStop: { subject: "task_id" },
  Skill: { subject: "skill", detail: "args" },
  WebSearch: { subject: "query" },
  SendMessage: { subject: "summary", detail: "message" },
  Monitor: { subject: "description", detail: "command" },
};

export function isClaudeToolName(name: string): name is ClaudeToolName {
  return Object.hasOwn(CLAUDE_TOOL_ARGUMENTS, name);
}

/**
 * Describes a call to one of Claude Code's own tools that share the one-line card. A call without its subject is
 * named by its detail (a message without a summary); null when it has neither.
 */
export function describeClaudeTool(
  tool: ClaudeToolName,
  args: Readonly<Record<string, unknown>>,
  isStreaming: boolean,
  result: ResultDisplay | null,
): ClaudeToolRenderer | null {
  const names = CLAUDE_TOOL_ARGUMENTS[tool];
  const argument = (name: string | undefined) => (name && isNonBlank(args[name]) ? args[name] : "");
  const detail = argument(names.detail);
  const output = result ? readOutput(result) : { text: "" };
  const subject = (tool === "TaskStop" && output.command) || argument(names.subject);
  if (!subject && !detail && !isStreaming) return null;
  return {
    kind: "claudeTool",
    tool,
    subject: subject || detail,
    detail: subject ? detail : "",
    output: output.text,
  };
}

/**
 * TaskStop and SendMessage answer with JSON that has a message for people; TaskStop's also has the command (or the
 * sub-agent's description) it stopped. Any other result is its text.
 */
function readOutput({ text, isError }: ResultDisplay): { text: string; command?: string } {
  if (isError || !text.trimStart().startsWith("{")) return { text };
  try {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value) || !isNonBlank(value.message)) return { text };
    return { text: value.message, ...(isNonBlank(value.command) ? { command: value.command } : {}) };
  } catch {
    return { text };
  }
}
