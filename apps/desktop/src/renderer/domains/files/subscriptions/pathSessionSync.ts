import { subscribeClosedWorkspaces } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { subscribeFileEntryChanges } from "../mutations/entryChanges";
import { type PathSession, type PathSessionActions, isUnderPath, normalizePath } from "../state/pathSessions";

type PathSessionStore<S extends PathSession> = {
  getState: () => { sessions: Record<string, S> } & PathSessionActions<S>;
  subscribe: (listener: () => void) => () => void;
};

type PathSessionReader<S extends PathSession> = {
  /** Reads the session's content again into its store. */
  read: (session: S) => Promise<void>;
  canRead: (session: S) => boolean;
  /** Whether a session needs its first read (default: it was opened with its content). */
  isUnread?: (session: S) => boolean;
};

/** Whether a change to `changedPaths` (none: anything may have changed) touches the session's path. */
function isTouchedBy(session: PathSession, changedPaths: string[] = []): boolean {
  if (changedPaths.length === 0) return true;
  return changedPaths.map(normalizePath).some((changed) => {
    return Boolean(changed) && (isUnderPath(session.path, changed) || isUnderPath(changed, session.path));
  });
}

/**
 * Keeps sessions in step with disk: reads one when it is unread, and again when
 * the daemon reports changes to its path, git changes in its workspace, or a
 * reconnect. Reads of one session never overlap; a request that arrives
 * mid-read runs once more afterwards.
 */
function startReading<S extends PathSession>(
  store: PathSessionStore<S>,
  { read, canRead, isUnread }: PathSessionReader<S>,
): () => void {
  const inFlight = new Map<string, { queued: boolean }>();

  const refresh = (key: string): void => {
    const session = store.getState().sessions[key];
    if (!session || !canRead(session)) return;
    const running = inFlight.get(key);
    if (running) {
      running.queued = true;
      return;
    }
    const entry = { queued: false };
    inFlight.set(key, entry);
    void read(session).finally(() => {
      inFlight.delete(key);
      if (entry.queued) refresh(key);
    });
  };

  const refreshWhere = (matches: (session: S) => boolean): void => {
    for (const session of Object.values(store.getState().sessions)) {
      if (matches(session)) refresh(session.key);
    }
  };

  let wasDisconnected = false;
  const stops = [
    subscribeDaemonEvent("workspace.files.changed", ({ workspaceId, changedRelativePaths }) =>
      refreshWhere(
        (session) =>
          (workspaceId === undefined || session.workspaceId === workspaceId) &&
          isTouchedBy(session, changedRelativePaths),
      ),
    ),
    subscribeDaemonEvent("git.changed", ({ workspaceId }) =>
      refreshWhere((session) => workspaceId === undefined || session.workspaceId === workspaceId),
    ),
    daemonClient.subscribeConnectionStatus((status) => {
      if (status === "disconnected") {
        wasDisconnected = true;
      } else if (status === "connected" && wasDisconnected) {
        // Events were missed while the daemon was away.
        wasDisconnected = false;
        refreshWhere(() => true);
      }
    }),
  ];
  if (isUnread) {
    stops.push(store.subscribe(() => refreshWhere(isUnread)));
    refreshWhere(isUnread);
  }

  return () => {
    for (const stop of stops) stop();
  };
}

/** Keeps a store's sessions in step with the disk, the file tree and the workspace list. */
export function startPathSessionSync<S extends PathSession>(
  store: PathSessionStore<S>,
  reader: PathSessionReader<S>,
): () => void {
  const stops = [
    startReading(store, reader),
    subscribeFileEntryChanges((change) => store.getState().followEntry(change)),
    subscribeClosedWorkspaces((closed) => store.getState().removeWhere((session) => closed.has(session.workspaceId))),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
