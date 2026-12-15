import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { sandboxKeys } from "../queries/sandboxQueries";

/** Re-reads a chat's domains or writes when the limits refuse it one. */
export function startSandboxSync(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("sandbox.domains.blocked", ({ sessionId }) => {
      void rendererQueryClient.invalidateQueries({ queryKey: sandboxKeys.chatDomains(getQueryScope(), sessionId) });
    }),
    subscribe("sandbox.writes.blocked", ({ sessionId }) => {
      void rendererQueryClient.invalidateQueries({ queryKey: sandboxKeys.chatWrites(getQueryScope(), sessionId) });
    }),
    // What was refused while there was no connection was not reported.
    daemonClient.subscribeConnectionStatus((status) => {
      if (status !== "connected") return;
      void rendererQueryClient.invalidateQueries({ queryKey: sandboxKeys.allDomains(getQueryScope()) });
      void rendererQueryClient.invalidateQueries({ queryKey: sandboxKeys.allWrites(getQueryScope()) });
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
