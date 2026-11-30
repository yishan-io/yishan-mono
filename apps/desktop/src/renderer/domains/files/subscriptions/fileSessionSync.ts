import { startFileSessionRefresh } from "./fileSessionRefresh";
import { startFileWorkspaceSync } from "./fileWorkspaceSync";

/** Starts everything that keeps file sessions in step with disk and with the workspace list. */
export function startFileSessionSync(): () => void {
  const stops = [startFileSessionRefresh(), startFileWorkspaceSync()];
  return () => {
    for (const stop of stops) stop();
  };
}
