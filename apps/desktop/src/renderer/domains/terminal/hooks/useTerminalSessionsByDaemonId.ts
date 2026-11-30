import { useMemo } from "react";
import { type TerminalSession, terminalSessionStore } from "../state/terminalSessionStore";

/** The terminal sessions by their daemon session id, re-derived when the sessions change. */
export function useTerminalSessionsByDaemonId(): Map<string, TerminalSession> {
  const sessions = terminalSessionStore((state) => state.sessions);
  return useMemo(
    () =>
      new Map(
        Object.values(sessions).flatMap((session) =>
          session.daemonSessionId ? [[session.daemonSessionId, session] as const] : [],
        ),
      ),
    [sessions],
  );
}
