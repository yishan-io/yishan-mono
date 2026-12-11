/** The prefix of every MCP tool's name: mcp__<server>__<tool>. */
const MCP_TOOL_PREFIX = "mcp__";
const SEPARATOR = "__";

/** An MCP tool's server and its own name, as the tool's name spells them. */
export type McpToolName = { readonly server: string; readonly tool: string };

/**
 * Splits an MCP tool's name (mcp__<server>__<tool>) into its server and tool;
 * null for any other tool. The server is as tool names spell it, with "-" as "_".
 */
export function parseMcpToolName(name: string): McpToolName | null {
  if (!name.startsWith(MCP_TOOL_PREFIX)) return null;
  const rest = name.slice(MCP_TOOL_PREFIX.length);
  const separator = rest.indexOf(SEPARATOR);
  if (separator <= 0 || separator + SEPARATOR.length >= rest.length) return null;
  return { server: rest.slice(0, separator), tool: rest.slice(separator + SEPARATOR.length) };
}

/** Yishan's own MCP server: its tools are the Yishan agent's, so they are shown without a server. */
export const YISHAN_MCP_SERVER = "yishan";

/** What Claude Code puts before the name of a connector set up on claude.ai. */
const CLAUDE_CONNECTOR_PREFIX = "claude_ai_";

/** A server's name for people: "claude_ai_Claude_Docs" is "Claude Docs". */
export function getMcpServerLabel(server: string): string {
  const name = server.startsWith(CLAUDE_CONNECTOR_PREFIX) ? server.slice(CLAUDE_CONNECTOR_PREFIX.length) : server;
  return name.replace(/_+/g, " ").trim() || server;
}

/** The tools of a computer-use server such as open-computer-use, which act on the user's desktop. */
const COMPUTER_USE_TOOLS: ReadonlySet<string> = new Set([
  "click",
  "drag",
  "query",
  "get_app_state",
  "list_apps",
  "perform_secondary_action",
  "press_key",
  "scroll",
  "set_value",
  "select_text",
  "type_text",
]);

/** Whether a tool is a computer-use server's: the server is named for computer use and the tool is one of its own. */
export function isComputerUseTool({ server, tool }: McpToolName): boolean {
  return server.includes("computer_use") && COMPUTER_USE_TOOLS.has(tool);
}
