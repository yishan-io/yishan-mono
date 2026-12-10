import { isNonBlank } from "../payload";

type Call = { readonly name: string; readonly arguments: Readonly<Record<string, unknown>> };

/** Yishan's own MCP server as Claude Code names its tools: they are the Yishan agent's tools. */
const YISHAN_MCP_PREFIX = "mcp__yishan__";

/**
 * Shows a Claude Code tool call with the Yishan agent's card for the same work: Claude's
 * `Read`/`Edit`/`Write`/`Bash`/`Grep`/`Glob` take differently named arguments, and Yishan's MCP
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
  }
  if (call.name.startsWith(YISHAN_MCP_PREFIX)) {
    return { ...call, name: call.name.slice(YISHAN_MCP_PREFIX.length) };
  }
  return call;
}
