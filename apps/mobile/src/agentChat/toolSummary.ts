const SUMMARY_KEYS = ["command", "path", "file_path", "filePath", "pattern", "url", "query", "description", "prompt"];
const MAX_LENGTH = 120;

/** One line that says what a tool call does: its command, path or query, else its first text argument. */
export function summarizeToolArguments(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  const record = args as Record<string, unknown>;
  const key = SUMMARY_KEYS.find((name) => typeof record[name] === "string" && record[name] !== "");
  const value = key ? record[key] : Object.values(record).find((entry) => typeof entry === "string" && entry !== "");
  if (typeof value !== "string") return "";
  const line = value.replace(/\s+/g, " ").trim();
  return line.length > MAX_LENGTH ? `${line.slice(0, MAX_LENGTH - 1)}…` : line;
}
