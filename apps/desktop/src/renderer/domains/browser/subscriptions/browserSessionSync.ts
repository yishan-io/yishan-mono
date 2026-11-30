import { startBrowserEventHandlers } from "./browserEventHandlers";
import { startBrowserWebviewSync } from "./browserWebviewSync";
import { startBrowserWorkspaceSync } from "./browserWorkspaceSync";

/** Starts everything that keeps browser sessions in step with the daemon, the workspace list and the webviews. */
export function startBrowserSessionSync(): () => void {
  const stops = [startBrowserEventHandlers(), startBrowserWorkspaceSync(), startBrowserWebviewSync()];
  return () => {
    for (const stop of stops) stop();
  };
}
