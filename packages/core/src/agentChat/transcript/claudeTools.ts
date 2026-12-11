import { isNonBlank } from "../payload";
import { YISHAN_MCP_SERVER } from "./mcpToolName";

type Call = { readonly name: string; readonly arguments: Readonly<Record<string, unknown>> };

/** Yishan's own MCP server as Claude Code names its tools: they are the Yishan agent's tools. */
const YISHAN_MCP_PREFIX = `mcp__${YISHAN_MCP_SERVER}__`;

/**
 * Shows a Claude Code tool call with the Yishan agent's card for the same work: Claude's
 * `Read`/`Edit`/`Write`/`Bash`/`Grep`/`Glob`, `Agent` and `AskUserQuestion` take differently named arguments, and Yishan's MCP
 * tools reach Claude under the server's prefix. Any other call is returned as it is.
 */
export function normalizeClaudeToolCall<T extends Call>(call: T): T {
  const args = call.arguments;
  const path = isNonBlank(args.file_path) ? { path: args.file_path } : {};
  switch (call.name) {
    case "Read":
      return { ...call, name: "read", arguments: { ...args, ...path } };
    case "Edit":
    case "MultiEdit":
      return { ...call, name: "edit", arguments: { ...args, ...path } };
    case "Write":
      return { ...call, name: "write", arguments: { ...args, ...path } };
    case "Bash":
      return { ...call, name: "bash" };
    case "Grep":
      return { ...call, name: "grep" };
    case "Glob":
      return { ...call, name: "find" };
    case "LS":
      return { ...call, name: "ls" };
    case "WebFetch":
      return { ...call, name: "web_fetch" };
    case "Agent":
    case "Task":
      // The Yishan agent's own Agent call already names its agent.
      return isNonBlank(args.agent) ? call : { ...call, name: "Agent", arguments: { ...args, agent: agentName(args) } };
    case "AskUserQuestion":
      return { ...call, name: "ask_user", arguments: { ...args, question: questionText(args) } };
  }
  if (call.name.startsWith(YISHAN_MCP_PREFIX)) {
    return { ...call, name: call.name.slice(YISHAN_MCP_PREFIX.length) };
  }
  return call;
}

/** The sub-agent an Agent call starts: Claude names its type, and runs a general-purpose one when it does not. */
function agentName(args: Readonly<Record<string, unknown>>): string {
  return isNonBlank(args.subagent_type) ? args.subagent_type : "general-purpose";
}

/** AskUserQuestion's questions as one text, one question per line. */
function questionText(args: Readonly<Record<string, unknown>>): string {
  const questions = Array.isArray(args.questions) ? args.questions : [];
  return questions
    .map((question: unknown) =>
      typeof question === "object" && question !== null ? (question as { question?: unknown }).question : undefined,
    )
    .filter(isNonBlank)
    .join("\n");
}
