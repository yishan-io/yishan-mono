import { subscribeClosedWorkspaces } from "@renderer/domains/workspace";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { subscribeHostEvent } from "@renderer/transport/host/events";
import { openBrowser, openLink } from "../openLink";
import { removeWebviewsForClosedTabs } from "../runtime/webviewRegistry";
import { browserSessionStore } from "../state/browserSessionStore";

/** Keeps browser sessions in step with the daemon, the workspace list and the webviews. `subscribe` is faked in tests. */
export function startBrowserSessionSync(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("browser.url.open", ({ workspaceId, url }) => {
      openBrowser({ workspaceId, url });
    }),
    // A webview asking for a new window opens the link in the app instead.
    subscribeHostEvent("webview.url.open", ({ url }) => {
      void openLink({ url });
    }),
    dropSessionsOfClosedWorkspaces(),
    destroyWebviewsOfClosedSessions(),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}

/** Drops the browser sessions of closed workspaces. */
function dropSessionsOfClosedWorkspaces(): () => void {
  return subscribeClosedWorkspaces((closed) => {
    browserSessionStore.getState().removeWhere((session) => closed.has(session.workspaceId));
  });
}

/** Destroys the webview of a page when its session goes away, whatever ended it. */
function destroyWebviewsOfClosedSessions(): () => void {
  return browserSessionStore.subscribe((state, previous) => {
    const closed = Object.keys(previous.sessions).some((id) => !(id in state.sessions));
    if (closed) removeWebviewsForClosedTabs(new Set(Object.keys(state.sessions)));
  });
}
