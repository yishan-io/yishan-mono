import type { AgentSessionActive, SessionSummary } from "@yishan-io/core/daemon/generated";

/** Where a session is: its agent waits for the user, works, has nothing to do, or its process ended. */
export type SessionStatus = "waiting" | "working" | "idle" | "exited";

/** What runs in a session tab. */
export type SessionKind = "ys" | "claude" | "terminal";

/** How a tab shows its session: an agent session as a chat (ys, or Claude Code in mode B), or a terminal. */
export type SessionSurface = "chat" | "terminal";

/** One daemon session shown as a tab on the phone. */
export type WorkspaceSession = {
  /** Unique across kinds: `ys:<id>` for an agent session (either agent), `terminal:<id>` for a terminal. */
  key: string;
  kind: SessionKind;
  surface: SessionSurface;
  sessionId: string;
  workspaceId: string;
  /** The session's own name; empty when it has none (the view shows a default). */
  title: string;
  status: SessionStatus;
};

const YS_STATUSES: Record<string, SessionStatus> = { waiting: "waiting", running: "working" };
const TERMINAL_AGENT_STATUSES: Record<string, SessionStatus> = { waiting: "waiting", working: "working" };

/**
 * The user's own agent chats, of ys and of Claude Code (mode B): subagents show inside their parent, scheduled
 * runs are not chats.
 */
export function toYsSessions(active: AgentSessionActive[]): WorkspaceSession[] {
  return active
    .filter((session) => !session.parentSessionId && !session.scheduled)
    .map((session) => ({
      key: `ys:${session.sessionId}`,
      kind: session.agent === "claude" ? "claude" : "ys",
      surface: "chat",
      sessionId: session.sessionId,
      workspaceId: session.workspaceId,
      title: session.name?.trim() ?? "",
      status: YS_STATUSES[session.status] ?? "idle",
    }));
}

/** Terminal sessions; one running Claude Code is a Claude tab (mode A). */
export function toTerminalSessions(summaries: SessionSummary[]): WorkspaceSession[] {
  return summaries.map((summary) => {
    const agentKind = summary.agentKind?.trim() ?? "";
    const exited = summary.status === "exited";
    return {
      key: `terminal:${summary.sessionId}`,
      kind: agentKind === "claude" ? "claude" : "terminal",
      surface: "terminal",
      sessionId: summary.sessionId,
      workspaceId: summary.workspaceId,
      title: summary.title?.trim() || agentKind,
      status: exited ? "exited" : (TERMINAL_AGENT_STATUSES[summary.agentStatus ?? ""] ?? "idle"),
    };
  });
}

/**
 * Sessions in the phone's own tab order: the stored keys first, then sessions
 * the phone has not ordered yet, in the order given.
 */
export function orderSessions(sessions: WorkspaceSession[], order: readonly string[]): WorkspaceSession[] {
  const rank = new Map(order.map((key, index) => [key, index]));
  const known = sessions.filter((session) => rank.has(session.key));
  known.sort((left, right) => (rank.get(left.key) ?? 0) - (rank.get(right.key) ?? 0));
  return [...known, ...sessions.filter((session) => !rank.has(session.key))];
}

/** The sessions waiting for the user. */
export function waitingSessions(sessions: WorkspaceSession[]): WorkspaceSession[] {
  return sessions.filter((session) => session.status === "waiting");
}

/** A workspace works while any of its sessions does, else waits when one waits (as on the desktop). */
export function workspaceStatus(sessions: WorkspaceSession[]): SessionStatus {
  if (sessions.some((session) => session.status === "working")) return "working";
  if (sessions.some((session) => session.status === "waiting")) return "waiting";
  return "idle";
}
