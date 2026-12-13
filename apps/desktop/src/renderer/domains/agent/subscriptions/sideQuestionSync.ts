import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { sideQuestionKeys } from "../queries/sideQuestionQueries";

/** Re-reads a chat's side questions when one is asked, answered or deleted. */
export function startSideQuestionSync(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("sideQuestion.changed", ({ sessionId }) => {
      void rendererQueryClient.invalidateQueries({ queryKey: sideQuestionKeys.list(getQueryScope(), sessionId) });
    }),
    // What changed while there was no connection was not reported.
    daemonClient.subscribeConnectionStatus((status) => {
      if (status !== "connected") return;
      void rendererQueryClient.invalidateQueries({ queryKey: sideQuestionKeys.all(getQueryScope()) });
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
