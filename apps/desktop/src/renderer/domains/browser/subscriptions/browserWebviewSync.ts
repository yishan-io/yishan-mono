import { removeWebviewsForClosedTabs } from "../runtime/webviewRegistry";
import { browserSessionStore } from "../state/browserSessionStore";

/**
 * Destroys the webview of a page when its session goes away, whatever ended
 * it (the user closing the tab, or its workspace closing).
 */
export function startBrowserWebviewSync(): () => void {
  return browserSessionStore.subscribe((state, previous) => {
    const closed = Object.keys(previous.sessions).some((id) => !(id in state.sessions));
    if (!closed) return;
    removeWebviewsForClosedTabs(new Set(Object.keys(state.sessions)));
  });
}
