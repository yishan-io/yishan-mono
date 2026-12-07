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

/** A past chat of either agent: a Yishan agent chat, or a Claude Code session resumed in a terminal. */
export type RecentAgentChat = AgentChatSummary & { agentKind: "ys" | "claude" };

type DaemonChatSummary = {
  sessionId: string;
  timestamp: number;
  name?: string;
  previewText?: string;
  model?: string;
  cwd?: string;
};

export const sessionQueries = {
  /** Past Yishan agent chats of a folder. Running chats add to them all the time, so always re-read. */
  history: (scope: QueryScope, cwd: string) =>
    queryOptions({
      queryKey: [scope, "agent-session-history", cwd],
      queryFn: () => listPastChats(cwd),
      staleTime: 0,
      networkMode: "always",
    }),
  /** A folder's most recent chats of both agents, most recent first; the daemon merges them. */
  recent: (scope: QueryScope, cwd: string, limit: number) =>
    queryOptions({
      queryKey: [scope, "agent-session-recent", cwd, limit],
      queryFn: () => listRecentChats(cwd, limit),
      staleTime: 0,
      networkMode: "always",
    }),
};

/** Most recent first. */
async function listPastChats(cwd: string): Promise<AgentChatSummary[]> {
  const { sessions } = await daemonClient.call("agentSession.listSessions", { cwd });
  return sortByRecency(sessions.map(toChatSummary));
}

/** Sessions of an agent this app cannot reopen are left out. */
async function listRecentChats(cwd: string, limit: number): Promise<RecentAgentChat[]> {
  const { sessions } = await daemonClient.call("agent.listRecentSessions", { cwd, limit });
  return sessions.flatMap(({ agentKind, ...session }) =>
    isRecentAgentKind(agentKind) ? [{ ...toChatSummary(session), agentKind }] : [],
  );
}

function isRecentAgentKind(agentKind: string): agentKind is RecentAgentChat["agentKind"] {
  return agentKind === "ys" || agentKind === "claude";
}

function toChatSummary({ name, timestamp, ...session }: DaemonChatSummary): AgentChatSummary {
  return { ...session, sessionName: name, timestamp: new Date(timestamp).toISOString() };
}

function sortByRecency(chats: AgentChatSummary[]): AgentChatSummary[] {
  return chats.sort((left, right) => timeOf(right) - timeOf(left));
}

function timeOf({ timestamp }: AgentChatSummary): number {
  return Date.parse(timestamp) || 0;
}
