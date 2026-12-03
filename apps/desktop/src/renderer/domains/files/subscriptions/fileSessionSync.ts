import { subscribeClosedWorkspaces } from "@renderer/domains/workspace";
import { subscribeFileEntryChanges } from "../mutations/entryChanges";
import { fileSessionStore, isUnderPath, normalizeSessionPath } from "../state/fileSessionStore";
import { startFileSessionRefresh } from "./fileSessionRefresh";

/** Sessions of a renamed or moved entry follow it, those of a deleted one close. */
function startFollowingEntries(): () => void {
  return subscribeFileEntryChanges((change) => {
    const { renamePath, removeWhere } = fileSessionStore.getState();
    if (change.kind === "renamed") {
      renamePath(change.workspaceId, change.fromPath, change.toPath);
      return;
    }
    const deleted = normalizeSessionPath(change.path);
    removeWhere((session) => session.workspaceId === change.workspaceId && isUnderPath(session.path, deleted));
  });
}

/** Drops the sessions of closed workspaces. */
function startClosingWithWorkspaces(): () => void {
  return subscribeClosedWorkspaces((closed) => {
    fileSessionStore.getState().removeWhere((session) => closed.has(session.workspaceId));
  });
}

/** Starts everything that keeps file sessions in step with the file tree, the disk and the workspace list. */
export function startFileSessionSync(): () => void {
  const stops = [startFollowingEntries(), startFileSessionRefresh(), startClosingWithWorkspaces()];
  return () => {
    for (const stop of stops) stop();
  };
}
