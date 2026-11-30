import { fileRpc } from "@renderer/domains/files";
import { subscribeDaemonConnectionStatus, subscribeDaemonEvent } from "@renderer/events";
import { gitRpc } from "../daemon/daemonGitClient";
import { type DiffSession, diffSessionStore } from "../state/diffSessionStore";

function normalize(path: string): string {
  return path
    .replace(/^\.\/+/, "")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

function isWithinOrEqual(path: string, candidate: string): boolean {
  return path === candidate || path.startsWith(`${candidate}/`) || candidate.startsWith(`${path}/`);
}

/** Whether a change to `changedPaths` (none: anything may have changed) touches the session's file. */
function isTouchedBy(session: DiffSession, changedPaths?: string[]): boolean {
  if (!changedPaths || changedPaths.length === 0) return true;
  const path = normalize(session.path);
  return changedPaths.some((changed) => {
    const normalized = normalize(changed);
    return Boolean(normalized) && isWithinOrEqual(path, normalized);
  });
}

/** A multi-file diff keeps the content it was opened with: its label is not a path to read. */
function isRefreshable(session: DiffSession | undefined): session is DiffSession {
  return Boolean(session && !(session.files && session.files.length > 0));
}

function readSessionDiff(session: DiffSession): Promise<{ oldContent: string; newContent: string }> {
  const { workspaceId, path, source } = session;
  if (source.kind === "commit") {
    return gitRpc().readCommitDiff({ workspaceId, commitHash: source.commitHash, relativePath: path });
  }
  if (source.kind === "branch") {
    return gitRpc().readBranchComparisonDiff({ workspaceId, targetBranch: source.targetBranch, relativePath: path });
  }
  return fileRpc().readDiff({ workspaceId, relativePath: path });
}

/** Reads one session's diff again; a failed read leaves the content as it is. */
async function readSession(key: string): Promise<void> {
  const session = diffSessionStore.getState().sessions[key];
  if (!isRefreshable(session)) return;
  try {
    const diff = await readSessionDiff(session);
    diffSessionStore.getState().setContent(key, { oldContent: diff.oldContent, newContent: diff.newContent });
  } catch {
    // Best-effort: the content shown stays until the next change.
  }
}

/**
 * Keeps diff sessions in step with the repository: reads a session's diff when
 * it is added, and again when the daemon reports file changes touching its
 * path, git changes in its workspace, or a reconnect. Reads of one diff never
 * overlap; a request that arrives mid-read runs once more afterwards.
 */
export function startDiffSessionRefresh(): () => void {
  const inFlight = new Map<string, { queued: boolean }>();
  const seen = new Set<string>();

  const refresh = (key: string): void => {
    const running = inFlight.get(key);
    if (running) {
      running.queued = true;
      return;
    }
    const entry = { queued: false };
    inFlight.set(key, entry);
    void readSession(key).finally(() => {
      inFlight.delete(key);
      if (entry.queued) refresh(key);
    });
  };

  const refreshMatching = (workspaceId: string | undefined, changedPaths?: string[]): void => {
    for (const session of Object.values(diffSessionStore.getState().sessions)) {
      if (!isRefreshable(session)) continue;
      if (workspaceId !== undefined && session.workspaceId !== workspaceId) continue;
      if (isTouchedBy(session, changedPaths)) refresh(session.key);
    }
  };

  const loadNewSessions = (): void => {
    const sessions = diffSessionStore.getState().sessions;
    for (const key of [...seen]) if (!sessions[key]) seen.delete(key);
    for (const session of Object.values(sessions)) {
      if (seen.has(session.key)) continue;
      seen.add(session.key);
      if (isRefreshable(session)) refresh(session.key);
    }
  };

  const stopStore = diffSessionStore.subscribe(loadNewSessions);
  const stopFiles = subscribeDaemonEvent("workspace.files.changed", (payload) =>
    refreshMatching(payload.workspaceId, payload.changedRelativePaths),
  );
  const stopGit = subscribeDaemonEvent("git.changed", (payload) => refreshMatching(payload.workspaceId));
  let wasDisconnected = false;
  const stopConnection = subscribeDaemonConnectionStatus((status) => {
    if (status === "disconnected") {
      wasDisconnected = true;
    } else if (status === "connected" && wasDisconnected) {
      // File and git events were missed while the daemon was away.
      wasDisconnected = false;
      refreshMatching(undefined);
    }
  });
  loadNewSessions();

  return () => {
    stopStore();
    stopFiles();
    stopGit();
    stopConnection();
  };
}
