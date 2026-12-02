import { closeDaemonTerminalSession, endTerminalSession, terminalSessionStore } from "@renderer/domains/terminal";

/** Closes every terminal session before a daemon restart; their tabs close with them. */
export async function closeTerminalTabsForDaemonRestart() {
  const sessions = Object.values(terminalSessionStore.getState().sessions);
  const daemonSessionIds = [
    ...new Set(sessions.map((session) => session.daemonSessionId).filter((id): id is string => Boolean(id))),
  ];

  const closeErrors: string[] = [];
  for (const sessionId of daemonSessionIds) {
    try {
      await closeDaemonTerminalSession({ sessionId });
    } catch (error) {
      closeErrors.push(sessionId);
      console.warn("[DaemonSettingsView] Failed to close terminal session", sessionId, error);
    }
  }

  for (const session of sessions) endTerminalSession(session.id);

  return closeErrors;
}
