/** What an MCP server runs or reaches, from its configuration entry: the command line or the URL. */
export function describeMcpServerTarget(config: unknown): string {
  if (!isRecord(config)) return "";
  if (typeof config.url === "string") return config.url;
  if (typeof config.command !== "string") return "";
  const args = Array.isArray(config.args) ? config.args.filter((arg): arg is string => typeof arg === "string") : [];
  return [config.command, ...args].join(" ");
}

/** The entry as the server dialog edits it: indented JSON. */
export function formatMcpServerConfig(config: unknown): string {
  return JSON.stringify(config ?? {}, null, 2);
}

/** The edited entry, or null when it is not a JSON object. */
export function parseMcpServerConfig(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
