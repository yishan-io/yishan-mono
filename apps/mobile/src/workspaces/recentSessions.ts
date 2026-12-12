import { formatAgentSessionTitle } from "@yishan-io/core/agentChat";
import type { RecentSession } from "@yishan-io/core/daemon/generated";

/** A workspace's past chat of ys or Claude Code, open or not. */
export type RecentChat = {
  kind: "ys" | "claude";
  sessionId: string;
  /** Empty when the chat has no name and no text (the view shows a default). */
  title: string;
  /** Its last change, in Unix milliseconds. */
  timestamp: number;
  /** A Claude Code process has it open now. */
  isRunning: boolean;
  /** The terminal session that process runs in; null outside Yishan's terminals. */
  terminalId: string | null;
};

/** The daemon's recent sessions as the phone lists them; those of other agents are left out. */
export function toRecentChats(sessions: RecentSession[]): RecentChat[] {
  return sessions.flatMap((session) => {
    const kind = session.agentKind;
    if (kind !== "ys" && kind !== "claude") return [];
    return [
      {
        kind,
        sessionId: session.sessionId,
        title: formatAgentSessionTitle(session.previewText ?? "", "", session.name),
        timestamp: session.timestamp,
        isRunning: session.running ?? false,
        terminalId: session.terminalId || null,
      },
    ];
  });
}
