import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/daemonEvents";
import { openBrowser } from "../commands/browserOpenCommands";

/** The daemon asking to open a URL opens a browser tab; returns one teardown. `subscribe` is faked in tests. */
export function startBrowserEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  return subscribe("browser.url.open", (payload) => {
    openBrowser({ workspaceId: payload.workspaceId, url: payload.url });
  });
}
