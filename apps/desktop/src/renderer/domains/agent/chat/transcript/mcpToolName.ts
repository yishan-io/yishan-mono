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
