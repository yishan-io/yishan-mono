import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { subscribeHostEvent } from "@renderer/transport/host/events";
import { openLink } from "../commands/browserLinkCommands";
import { openBrowser } from "../commands/browserOpenCommands";

/** Opens the URLs the daemon or a webview asks to open; returns one teardown. `subscribe` is faked in tests. */
export function startBrowserEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("browser.url.open", (payload) => {
      openBrowser({ workspaceId: payload.workspaceId, url: payload.url });
    }),
    // A webview asking for a new window opens the link in the app instead.
    subscribeHostEvent("webview.url.open", ({ url }) => {
      void openLink({ url });
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
