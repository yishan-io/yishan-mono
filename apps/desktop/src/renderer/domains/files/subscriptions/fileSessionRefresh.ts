import { call } from "@renderer/transport/daemon";
import { subscribeConnectionStatus } from "@renderer/transport/daemon";
import { subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { isFileNotFoundError } from "@shared/errors/getErrorMessage";
import { isExcalidrawFile } from "../features/file-editor/monaco/editorLanguage";
import { LARGE_FILE_OPEN_THRESHOLD_BYTES, getUtf8ByteLength } from "../features/file-manager/fileTreeEntries";
import { type FileSession, fileSessionStore } from "../state/fileSessionStore";

function isWithinOrEqual(path: string, candidate: string): boolean {
  return path === candidate || path.startsWith(`${candidate}/`) || candidate.startsWith(`${path}/`);
}

function normalize(path: string): string {
  return path
    .replace(/^\.\/+/, "")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

/** Whether a change to `changedPaths` (none: anything may have changed) touches the session's file. */
function isTouchedBy(session: FileSession, changedPaths?: string[]): boolean {
  if (!changedPaths || changedPaths.length === 0) return true;
  return changedPaths.some((changed) => {
    const normalized = normalize(changed);
    return Boolean(normalized) && isWithinOrEqual(session.path, normalized);
  });
}

function isReadable(session: FileSession | undefined): session is FileSession {
  return Boolean(session && session.view === "file" && !session.unsupported);
}

/** Reads one session's file from disk; a modified session keeps its edits, a missing file marks it deleted. */
async function readSession(key: string): Promise<void> {
  const session = fileSessionStore.getState().sessions[key];
  if (!isReadable(session)) return;
  try {
    const response = await call("file.read", { workspaceId: session.workspaceId, path: session.path });
    const current = fileSessionStore.getState().sessions[key];
    if (!current) return;
    const isTooLarge =
      !current.isLoaded &&
      !isExcalidrawFile(current.path) &&
      getUtf8ByteLength(response.content) > LARGE_FILE_OPEN_THRESHOLD_BYTES;
    if (isTooLarge) fileSessionStore.getState().setUnsupported(key, "size");
    else fileSessionStore.getState().applyDisk(key, { content: response.content, deleted: false });
  } catch (error) {
    if (isFileNotFoundError(error)) fileSessionStore.getState().applyDisk(key, { content: "", deleted: true });
    else if (!session.isLoaded) console.error("Failed to load workspace file", error);
  }
}

/**
 * Keeps file sessions in step with disk: loads a session's content when it is
 * added, and re-reads sessions when the daemon reports file or git changes in
 * their workspace or reconnects. Reads of one file never overlap; a request
 * that arrives mid-read runs once more afterwards.
 */
export function startFileSessionRefresh(): () => void {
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
    for (const session of Object.values(fileSessionStore.getState().sessions)) {
      if (!isReadable(session)) continue;
      if (workspaceId !== undefined && session.workspaceId !== workspaceId) continue;
      if (isTouchedBy(session, changedPaths)) refresh(session.key);
    }
  };

  const loadNewSessions = (): void => {
    for (const session of Object.values(fileSessionStore.getState().sessions)) {
      if (isReadable(session) && !session.isLoaded) refresh(session.key);
    }
  };

  const stopStore = fileSessionStore.subscribe(loadNewSessions);
  const stopFiles = subscribeDaemonEvent("workspace.files.changed", (payload) =>
    refreshMatching(payload.workspaceId, payload.changedRelativePaths),
  );
  const stopGit = subscribeDaemonEvent("git.changed", (payload) => refreshMatching(payload.workspaceId));
  let wasDisconnected = false;
  const stopConnection = subscribeConnectionStatus((status) => {
    if (status === "disconnected") {
      wasDisconnected = true;
    } else if (status === "connected" && wasDisconnected) {
      // File events were missed while the daemon was away.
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
