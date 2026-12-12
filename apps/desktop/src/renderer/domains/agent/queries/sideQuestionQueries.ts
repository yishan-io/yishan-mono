import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const sideQuestionKeys = {
  all: (scope: QueryScope) => [scope, "side-questions"] as const,
  list: (scope: QueryScope, sessionId: string) => [...sideQuestionKeys.all(scope), sessionId] as const,
};

/** A chat's side questions, newest first; the daemon's change event keeps them current. */
export const sideQuestionQueries = {
  list: (scope: QueryScope, sessionId: string) =>
    queryOptions({
      queryKey: sideQuestionKeys.list(scope, sessionId),
      queryFn: async () => (await daemonClient.call("sideQuestion.list", { sessionId })).sideQuestions,
      networkMode: "always",
    }),
};
