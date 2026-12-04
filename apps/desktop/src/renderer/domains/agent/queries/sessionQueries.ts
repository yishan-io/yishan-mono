import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { PiSessionSummary } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";
import type { AgentSession } from "../state/agentSessionStore";

/** A past chat and the agent that reopens it; `timestamp` is an ISO date. */
export type AgentChatSummary = PiSessionSummary & Pick<AgentSession, "agent">;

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

/** Most recent first. Fails only when neither agent's list loads. */
async function listPastChats(cwd: string): Promise<AgentChatSummary[]> {
  const [pi, ys] = await Promise.allSettled([
    daemonClient.call("pi.listSessions", { cwd }),
    daemonClient.call("agentSession.listSessions", { cwd }),
  ]);
  if (pi.status === "rejected" && ys.status === "rejected") throw pi.reason;
  const chats: AgentChatSummary[] = [];
  if (pi.status === "fulfilled") chats.push(...pi.value.map((session) => ({ ...session, agent: "pi" as const })));
  if (ys.status === "fulfilled") {
    for (const { name, timestamp, ...session } of ys.value.sessions) {
      chats.push({ ...session, sessionName: name, timestamp: new Date(timestamp).toISOString(), agent: "ys" });
    }
  }
  return chats.sort((left, right) => timeOf(right) - timeOf(left));
}

function timeOf({ timestamp }: AgentChatSummary): number {
  return Date.parse(timestamp) || 0;
}
