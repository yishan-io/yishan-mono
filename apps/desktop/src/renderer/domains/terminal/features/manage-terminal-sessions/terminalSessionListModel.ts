import type { TerminalSessionLifecycleEvent } from "../../daemon/terminalWireTypes";
import type { TerminalSessionSummary } from "../../daemon/terminalWireTypes";
import { findSessionByDaemonId } from "../../state/terminalSessionStore";
import { endTerminalSession } from "../../terminalSessionFlows";

/** One stable React key per terminal session row. */
export function buildSessionActionKey(sessionId: string): string {
  return sessionId.trim();
}

/** Applies one lifecycle event to session state while preserving deterministic session ordering. */
export function applyLifecycleEvent(
  previousSessions: TerminalSessionSummary[],
  event: TerminalSessionLifecycleEvent,
): TerminalSessionSummary[] {
  const sessionById = new Map(previousSessions.map((session) => [session.sessionId, session]));
  if (event.type === "session.exited" || event.session.status === "exited") {
    sessionById.delete(event.session.sessionId);
  } else {
    sessionById.set(event.session.sessionId, event.session);
  }
  return sortTerminalSessions(Array.from(sessionById.values()));
}

/** Sorts terminal sessions by session id for stable rendering. */
export function sortTerminalSessions(sessions: TerminalSessionSummary[]): TerminalSessionSummary[] {
  return [...sessions].sort((left, right) => left.sessionId.localeCompare(right.sessionId));
}

/** Ends the terminal session backed by one stopped daemon session; its tab closes with it. */
export function closeTerminalTabsForSession(sessionId: string): void {
  const session = findSessionByDaemonId(sessionId.trim());
  if (session) endTerminalSession(session.id);
}

/** Resolves one display pair of workspace and repo names for one terminal session. */
export function resolveSessionLocationLabel(input: {
  session: TerminalSessionSummary;
  workspaceNameById: Map<string, string>;
  workspaceRepoIdByWorkspaceId: Map<string, string>;
  repoNameById: Map<string, string>;
  unknownWorkspaceLabel: string;
  unknownRepoLabel: string;
}): { workspaceName: string; repoName: string } {
  const workspaceId = input.session.workspaceId?.trim();
  if (!workspaceId) {
    return {
      workspaceName: input.unknownWorkspaceLabel,
      repoName: input.unknownRepoLabel,
    };
  }

  const workspaceName = input.workspaceNameById.get(workspaceId) ?? input.unknownWorkspaceLabel;
  const repoId = input.workspaceRepoIdByWorkspaceId.get(workspaceId);
  const repoName = repoId ? (input.repoNameById.get(repoId) ?? input.unknownRepoLabel) : input.unknownRepoLabel;
  return {
    workspaceName,
    repoName,
  };
}
