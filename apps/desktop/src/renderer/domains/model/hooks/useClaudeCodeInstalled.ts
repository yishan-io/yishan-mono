import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { cliToolQueries } from "../queries/cliToolQueries";

/** Whether Claude Code's CLI is installed on the daemon's machine, so it can be offered as an agent. */
export function useClaudeCodeInstalled(): boolean {
  const { data } = useQuery(cliToolQueries.statuses(useQueryScope()));
  return data?.some((status) => status.toolId === "claude" && status.installed) ?? false;
}
