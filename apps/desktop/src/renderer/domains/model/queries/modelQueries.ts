import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { ModelInfo } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";

/** The agent whose models are listed: pi, or the Yishan agent built into the daemon. */
export type ModelAgent = "pi" | "ys";

/** A model to choose, under its full "provider/model" id. */
export type ModelChoice = ModelInfo & { provider?: string };

export const modelKeys = {
  list: (scope: QueryScope, agent: ModelAgent) => [scope, "models", agent] as const,
};

export const modelQueries = {
  /** The models an agent can run. They follow the signed-in providers, which also change outside the app: always re-read. */
  list: (scope: QueryScope, agent: ModelAgent) =>
    queryOptions({
      queryKey: modelKeys.list(scope, agent),
      queryFn: () => (agent === "ys" ? listYsModels() : listPiModels()),
      staleTime: 0,
      networkMode: "always",
    }),
};

async function listPiModels(): Promise<ModelChoice[]> {
  return (await daemonClient.call("agent.listModels", { agentKind: "pi" })).models;
}

async function listYsModels(): Promise<ModelChoice[]> {
  const { models } = await daemonClient.call("agentSession.listModels");
  return models.map(({ provider, id, name, reasoning }) => ({ id: `${provider}/${id}`, name, reasoning, provider }));
}
