import { startDiffEntrySync } from "./diffEntrySync";
import { startDiffSessionRefresh } from "./diffSessionRefresh";
import { startDiffWorkspaceSync } from "./diffWorkspaceSync";

/** Starts everything that keeps diff sessions in step with the repository, the file tree and the workspace list. */
export function startDiffSessionSync(): () => void {
  const stops = [startDiffSessionRefresh(), startDiffWorkspaceSync(), startDiffEntrySync()];
  return () => {
    for (const stop of stops) stop();
  };
}
