import { subscribeFileEntryChanges } from "@renderer/domains/files";
import { subscribeClosedWorkspaces } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { readDiff } from "../queries/readDiff";
import { type DiffSession, diffSessionStore } from "../state/diffSessionStore";

function normalize(path: string): string {
  return path
    .replace(/\\/g, "/")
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

/** Reads one session's diff again; a failed read leaves the content as it is. */
async function readSession(key: string): Promise<void> {
  const session = diffSessionStore.getState().sessions[key];
  if (!isRefreshable(session)) return;
  try {
    const diff = await readDiff(session);
    diffSessionStore.getState().setContent(key, { oldContent: diff.oldContent, newContent: diff.newContent });
  } catch {
    // Best-effort: the content shown stays until the next change.
  }
}

/**
 * Keeps diff sessions in step with the repository: reads a session's diff again when the daemon reports file changes touching its
 * path, git changes in its workspace, or a reconnect. Reads of one diff never
 * overlap; a request that arrives mid-read runs once more afterwards.
 */
function startRefresh(): () => void {
  const inFlight = new Map<string, { queued: boolean }>();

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

  const stopFiles = subscribeDaemonEvent("workspace.files.changed", (payload) =>
    refreshMatching(payload.workspaceId, payload.changedRelativePaths),
  );
  const stopGit = subscribeDaemonEvent("git.changed", (payload) => refreshMatching(payload.workspaceId));
  let wasDisconnected = false;
  const stopConnection = daemonClient.subscribeConnectionStatus((status) => {
    if (status === "disconnected") {
      wasDisconnected = true;
    } else if (status === "connected" && wasDisconnected) {
      // File and git events were missed while the daemon was away.
      wasDisconnected = false;
      refreshMatching(undefined);
    }
  });

  return () => {
    stopFiles();
    stopGit();
    stopConnection();
  };
}

/** Drops the diff sessions of closed workspaces. */
function startWorkspaceSync(): () => void {
  return subscribeClosedWorkspaces((closed) => {
    diffSessionStore.getState().removeWhere((session) => closed.has(session.workspaceId));
  });
}

/** Diff sessions follow the file tree: a renamed file's diff takes the new path, a deleted file's diff closes. */
function startEntrySync(): () => void {
  return subscribeFileEntryChanges((change) => {
    const { renamePath, removeWhere } = diffSessionStore.getState();
    if (change.kind === "renamed") {
      renamePath(change.workspaceId, change.fromPath, change.toPath);
      return;
    }
    const deleted = normalize(change.path);
    removeWhere(({ workspaceId, path }) => {
      if (workspaceId !== change.workspaceId) return false;
      const diffPath = normalize(path);
      return diffPath === deleted || (change.isDirectory && diffPath.startsWith(`${deleted}/`));
    });
  });
}

/** Starts everything that keeps diff sessions in step with the repository, the file tree and the workspace list. */
export function startDiffSessionSync(): () => void {
  const stops = [startRefresh(), startWorkspaceSync(), startEntrySync()];
  return () => {
    for (const stop of stops) stop();
  };
}
