import { subscribeFileEntryChanges } from "@renderer/domains/files";
import { diffSessionStore } from "../state/diffSessionStore";

/** Diff sessions follow the file tree: a renamed file's diff takes the new path, a deleted file's diff closes. */
export function startDiffEntrySync(): () => void {
  return subscribeFileEntryChanges((change) => {
    if (change.kind === "renamed") {
      diffSessionStore.getState().renamePath(change.workspaceId, change.fromPath, change.toPath);
    } else {
      diffSessionStore.getState().removeUnderPath(change.workspaceId, change.path, change.isDirectory);
    }
  });
}
