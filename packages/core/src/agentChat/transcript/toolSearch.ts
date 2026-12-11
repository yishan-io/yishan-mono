import { parseMcpToolName } from "./mcpToolName";

/** The prefix of a ToolSearch query that loads tools by name: select:<name>[,<name>...]. */
const SELECT_PREFIX = "select:";

/**
 * Reads a Claude Code ToolSearch query: the tools it loads, named without their MCP server, or the
 * keywords it searches for as they were written.
 */
export function parseToolSearchQuery(query: string): { mode: "load" | "search"; subject: string } {
  const text = query.trim();
  if (!text.startsWith(SELECT_PREFIX)) return { mode: "search", subject: text };
  const tools = text
    .slice(SELECT_PREFIX.length)
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "")
    .map((name) => parseMcpToolName(name)?.tool ?? name);
  return { mode: "load", subject: tools.join(", ") };
}
