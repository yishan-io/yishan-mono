import { subscribeFileEntryChanges } from "../fileEntryEvents";
import { fileSessionStore } from "../state/fileSessionStore";
import { startFileSessionRefresh } from "./fileSessionRefresh";
import { startFileWorkspaceSync } from "./fileWorkspaceSync";

/** Sessions of a renamed or moved entry follow it, those of a deleted one close. */
function startFollowingEntries(): () => void {
  return subscribeFileEntryChanges((change) => {
    const sessions = fileSessionStore.getState();
    if (change.kind === "renamed") sessions.renamePath(change.workspaceId, change.fromPath, change.toPath);
    else sessions.removeUnderPath(change.workspaceId, change.path);
  });
}

/** Starts everything that keeps file sessions in step with the file tree, the disk and the workspace list. */
export function startFileSessionSync(): () => void {
  const stops = [startFollowingEntries(), startFileSessionRefresh(), startFileWorkspaceSync()];
  return () => {
    for (const stop of stops) stop();
  };
}
