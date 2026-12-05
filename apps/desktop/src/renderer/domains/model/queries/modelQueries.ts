import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { ModelInfo } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";

/** A model to choose, under its full "provider/model" id. */
export type ModelChoice = ModelInfo & { provider?: string };

export const modelKeys = {
  list: (scope: QueryScope) => [scope, "models", "ys"] as const,
};

export const modelQueries = {
  /** The models the Yishan agent can run. They follow the signed-in providers, which also change outside the app: always re-read. */
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: modelKeys.list(scope),
      queryFn: listModels,
      staleTime: 0,
      networkMode: "always",
    }),
};

async function listModels(): Promise<ModelChoice[]> {
  const { models } = await daemonClient.call("agentSession.listModels");
  return models.map(({ provider, id, name, reasoning }) => ({ id: `${provider}/${id}`, name, reasoning, provider }));
}
