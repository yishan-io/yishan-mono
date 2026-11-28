import type { AgentChatRuntime } from "@renderer/domains/workbench";
import { listActivePiSessions, listPiSessions } from "../daemon/daemonAgentProcedures";
import { listActiveAgentSessions, listAgentSessions } from "../daemon/daemonAgentSessionProcedures";
import type { PiSessionSummary } from "../daemon/daemonAgentTypes";

/**
 * Session listings across both chat agents. Pi and Yishan agent sessions
 * appear together; each carries the agent that reopens it.
 */

/** One stored chat session; timestamp is an ISO date. */
export type AgentChatSessionSummary = PiSessionSummary & {
  /** Absent means pi. */
  runtime?: AgentChatRuntime;
};

/** One chat session the daemon holds open, with the agent that serves it. */
export type ActiveAgentChatSession = {
  sessionId: string;
  tabId: string;
  workspaceId: string;
  cwd: string;
  /** Absent means pi. */
  runtime?: AgentChatRuntime;
};

/**
 * Lists the chat sessions of both agents that the daemon holds open, for
 * restoring tabs after a desktop restart. Yishan agent child sessions belong
 * to their parent tab and are left out. Fails only when neither list loads.
 */
export async function listActiveAgentChatSessions(): Promise<ActiveAgentChatSession[]> {
  const [pi, ys] = await Promise.allSettled([listActivePiSessions({}), listActiveAgentSessions()]);
  if (pi.status === "rejected" && ys.status === "rejected") {
    throw pi.reason;
  }
  const sessions: ActiveAgentChatSession[] = pi.status === "fulfilled" ? [...pi.value] : [];
  if (ys.status === "fulfilled") {
    for (const session of ys.value) {
      if (session.parentSessionId) continue;
      const { sessionId, tabId, workspaceId, cwd } = session;
      sessions.push({ sessionId, tabId, workspaceId, cwd, runtime: "ys" });
    }
  }
  return sessions;
}

/**
 * Lists a cwd's stored chat sessions of both agents, most recent first. Fails
 * only when neither list loads.
 */
export async function fetchAgentChatSessionHistory(cwd: string): Promise<AgentChatSessionSummary[]> {
  const [pi, ys] = await Promise.allSettled([listPiSessions({ cwd }), listAgentSessions({ cwd })]);
  if (pi.status === "rejected" && ys.status === "rejected") {
    throw pi.reason;
  }
  const sessions: AgentChatSessionSummary[] = pi.status === "fulfilled" ? [...pi.value] : [];
  if (ys.status === "fulfilled") {
    for (const session of ys.value) {
      sessions.push({
        sessionId: session.sessionId,
        timestamp: new Date(session.timestamp).toISOString(),
        ...(session.model ? { model: session.model } : {}),
        ...(session.previewText ? { previewText: session.previewText } : {}),
        ...(session.name ? { sessionName: session.name } : {}),
        cwd: session.cwd,
        runtime: "ys",
      });
    }
  }
  return sessions.sort((a, b) => timeOf(b) - timeOf(a));
}

function timeOf(session: AgentChatSessionSummary): number {
  const time = Date.parse(session.timestamp);
  return Number.isNaN(time) ? 0 : time;
}
