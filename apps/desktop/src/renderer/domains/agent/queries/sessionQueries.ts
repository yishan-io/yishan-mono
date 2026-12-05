import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

/** A past chat; `timestamp` is an ISO date. */
export type AgentChatSummary = {
  sessionId: string;
  timestamp: string;
  model?: string;
  previewText?: string;
  sessionName?: string;
  cwd?: string;
};

export const sessionQueries = {
  /** Past chats of a folder, of both agents. Running chats add to them all the time, so always re-read. */
  history: (scope: QueryScope, cwd: string) =>
    queryOptions({
      queryKey: [scope, "agent-session-history", cwd],
      queryFn: () => listPastChats(cwd),
      staleTime: 0,
      networkMode: "always",
    }),
};

/** Most recent first. */
async function listPastChats(cwd: string): Promise<AgentChatSummary[]> {
  const { sessions } = await daemonClient.call("agentSession.listSessions", { cwd });
  const chats = sessions.map(({ name, timestamp, ...session }) => ({
    ...session,
    sessionName: name,
    timestamp: new Date(timestamp).toISOString(),
  }));
  return chats.sort((left, right) => timeOf(right) - timeOf(left));
}

function timeOf({ timestamp }: AgentChatSummary): number {
  return Date.parse(timestamp) || 0;
}
