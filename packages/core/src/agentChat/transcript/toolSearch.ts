import { YISHAN_MCP_SERVER, getMcpServerLabel, parseMcpToolName } from "./mcpToolName";

/** The prefix of a ToolSearch query that loads tools by name: select:<name>[,<name>...]. */
const SELECT_PREFIX = "select:";

/**
 * Reads a Claude Code ToolSearch query: the tools it loads, or the keywords it searches for as
 * they were written.
 */
export function parseToolSearchQuery(query: string): { mode: "load" | "search"; subject: string } {
  const text = query.trim();
  if (!text.startsWith(SELECT_PREFIX)) return { mode: "search", subject: text };
  const tools = text
    .slice(SELECT_PREFIX.length)
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "")
    .map(getToolLabel);
  return { mode: "load", subject: tools.join(", ") };
}

/** A tool's name; another MCP server's tool is named with its server, since servers share names like "search". */
function getToolLabel(name: string): string {
  const mcp = parseMcpToolName(name);
  if (!mcp) return name;
  return mcp.server === YISHAN_MCP_SERVER ? mcp.tool : `${getMcpServerLabel(mcp.server)} · ${mcp.tool}`;
}
