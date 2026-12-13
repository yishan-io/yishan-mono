import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import type { SideQuestion } from "@yishan-io/core/daemon/generated";
import { sideQuestionKeys } from "../queries/sideQuestionQueries";

/** Re-reads a chat's side questions when one is asked, answered or deleted, and follows the text of a running answer. */
export function startSideQuestionSync(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("sideQuestion.changed", ({ sessionId }) => {
      void rendererQueryClient.invalidateQueries({ queryKey: sideQuestionKeys.list(getQueryScope(), sessionId) });
    }),
    subscribe("sideQuestion.progress", ({ sessionId, sideQuestionId, exchangeId, text }) => {
      rendererQueryClient.setQueryData<SideQuestion[]>(sideQuestionKeys.list(getQueryScope(), sessionId), (items) =>
        items?.map((item) => (item.id === sideQuestionId ? withAnswerSoFar(item, exchangeId, text) : item)),
      );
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

function withAnswerSoFar(item: SideQuestion, exchangeId: string, answer: string): SideQuestion {
  return {
    ...item,
    exchanges: item.exchanges.map((exchange) =>
      exchange.id === exchangeId && exchange.state === "running" ? { ...exchange, answer } : exchange,
    ),
  };
}
