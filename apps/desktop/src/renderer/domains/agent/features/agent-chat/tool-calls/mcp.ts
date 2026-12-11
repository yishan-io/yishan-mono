/** How many argument values the summary row shows, and how long each may be. */
const SUMMARY_VALUES = 3;
const SUMMARY_VALUE_LENGTH = 60;

/** An MCP tool call as its card shows it. */
export type McpCall = {
  /** The tool's name as words: "get_app_state" is "Get app state". */
  action: string;
  /** The call's argument values in brief, such as the app and the text typed. */
  target: string;
  /** Every argument, as a name and its value in text. */
  entries: [string, string][];
};

/** Describes a call to an MCP server's tool from its arguments. */
export function parseMcpCall(tool: string, args: Readonly<Record<string, unknown>>): McpCall {
  const entries = Object.entries(args).map(([name, value]): [string, string] => [
    name,
    typeof value === "string" ? value : JSON.stringify(value, null, 2),
  ]);
  return {
    action: humanize(tool),
    target: getArgumentsSummary(args),
    entries,
  };
}

/** A call's first text and number arguments in brief, on one line. */
export function getArgumentsSummary(args: Readonly<Record<string, unknown>>): string {
  return Object.values(args)
    .filter((value) => (typeof value === "string" && value.trim() !== "") || typeof value === "number")
    .slice(0, SUMMARY_VALUES)
    .map((value) => truncate(String(value)))
    .join(" · ");
}

/**
 * An MCP tool's result for reading: compact JSON is indented. Text that JSON.parse would not give back exactly,
 * such as an id too long for a number, stays as it is.
 */
export function formatMcpOutput(text: string): string {
  if (!/^\s*[{[]/.test(text)) return text;
  try {
    const value: unknown = JSON.parse(text);
    return JSON.stringify(value) === text.trim() ? JSON.stringify(value, null, 2) : text;
  } catch {
    return text;
  }
}

function humanize(tool: string): string {
  const words = tool.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : tool;
}

/** Every argument of a call, as a name and its value in text. */
export function argumentEntries(args: Readonly<Record<string, unknown>>): [string, string][] {
  return Object.entries(args).map(([name, value]) => [name, typeof value === "string" ? value : JSON.stringify(value)]);
}

/** A value shortened to one line for a card's summary row. */
export function truncate(value: string): string {
  const line = value.replace(/\s+/g, " ").trim();
  return line.length > SUMMARY_VALUE_LENGTH ? `${line.slice(0, SUMMARY_VALUE_LENGTH - 1)}…` : line;
}
