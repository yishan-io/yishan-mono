import { subscribeClosedWorkspaces } from "@renderer/domains/workspace";
import { subscribeFileEntryChanges } from "../mutations/entryChanges";
import { fileSessionStore } from "../state/fileSessionStore";
import { startFileSessionRefresh } from "./fileSessionRefresh";

/** Sessions of a renamed or moved entry follow it, those of a deleted one close. */
function startFollowingEntries(): () => void {
  return subscribeFileEntryChanges((change) => {
    const sessions = fileSessionStore.getState();
    if (change.kind === "renamed") sessions.renamePath(change.workspaceId, change.fromPath, change.toPath);
    else sessions.removeUnderPath(change.workspaceId, change.path);
  });
}

/** Drops the sessions of closed workspaces. */
function startClosingWithWorkspaces(): () => void {
  return subscribeClosedWorkspaces((closed) => {
    for (const id of closed) fileSessionStore.getState().removeWorkspace(id);
  });
}

/** Starts everything that keeps file sessions in step with the file tree, the disk and the workspace list. */
export function startFileSessionSync(): () => void {
  const stops = [startFollowingEntries(), startFileSessionRefresh(), startClosingWithWorkspaces()];
  return () => {
    for (const stop of stops) stop();
  };
}
