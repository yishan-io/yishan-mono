/**
 * Workbench event handlers — the daemon asking to open a URL opens a browser tab.
 */
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/events";
import { tabStore } from "../../../domains/workbench/state/tabStore";

/** Starts the workbench daemon event handlers; returns one teardown. `subscribe` is faked in tests. */
export function startWorkbenchEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  return subscribe("browser.url.open", (payload) => {
    tabStore
      .getState()
      .openTab(
        { kind: "browser", workspaceId: payload.workspaceId, url: payload.url },
        { workspaceId: payload.workspaceId },
      );
  });
}
