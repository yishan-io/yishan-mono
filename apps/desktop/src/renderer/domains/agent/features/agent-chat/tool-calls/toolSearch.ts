import type { ResultDisplay } from "@yishan-io/core/agentChat";

/**
 * What a ToolSearch call found: the matched tools' full names, one per line. Claude Code reports them only in
 * the result's details; the text says why when there are none.
 */
export function getToolSearchOutput(result: ResultDisplay | null): string {
  const matches = result?.details?.matches;
  const names = Array.isArray(matches) ? matches.filter((name) => typeof name === "string") : [];
  return names.length > 0 ? names.join("\n") : (result?.text ?? "");
}
