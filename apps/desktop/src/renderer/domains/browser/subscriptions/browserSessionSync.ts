import { getQueryScope } from "@renderer/domains/session";
import { getWorkspaces, isWorkspaceListLoaded } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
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

/**
 * Drops the browser sessions of workspaces that were closed. A workspace that
 * leaves the list within one scope was closed or deleted (workspaces do not
 * vanish otherwise); a scope change (organization switch) only shows another
 * list, so its sessions stay.
 */
function dropSessionsOfClosedWorkspaces(): () => void {
  let baseline: { scope: string; ids: Set<string> } | undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const scope = JSON.stringify(getQueryScope());
    const ids = new Set(getWorkspaces().map((workspace) => workspace.id));
    const previous = baseline;
    baseline = { scope, ids };
    if (!previous || previous.scope !== scope) return;
    for (const id of previous.ids) {
      if (!ids.has(id)) browserSessionStore.getState().removeWorkspace(id);
    }
  });
}

/** Destroys the webview of a page when its session goes away, whatever ended it. */
function destroyWebviewsOfClosedSessions(): () => void {
  return browserSessionStore.subscribe((state, previous) => {
    const closed = Object.keys(previous.sessions).some((id) => !(id in state.sessions));
    if (closed) removeWebviewsForClosedTabs(new Set(Object.keys(state.sessions)));
  });
}
