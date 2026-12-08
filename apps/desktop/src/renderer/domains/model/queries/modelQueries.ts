import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { ModelInfo } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";

/** A model to choose, under its full "provider/model" id. A custom endpoint's model carries the endpoint's name. */
export type ModelChoice = ModelInfo & { provider?: string; providerName?: string; custom?: boolean };

/** Whose models: the Yishan agent's, or Claude Code's. */
export type ModelAgent = "ys" | "claude";

export const modelKeys = {
  list: (scope: QueryScope, agent: ModelAgent = "ys") => [scope, "models", agent] as const,
};

export const modelQueries = {
  /**
   * The models an agent can run. The Yishan agent's follow the signed-in providers, which also change outside
   * the app: always re-read. Claude Code's are its aliases for the latest model of each family, which do not change.
   */
  list: (scope: QueryScope, agent: ModelAgent = "ys") =>
    queryOptions({
      queryKey: modelKeys.list(scope, agent),
      queryFn: agent === "claude" ? listClaudeModels : listModels,
      staleTime: agent === "claude" ? Number.POSITIVE_INFINITY : 0,
      networkMode: "always",
    }),
};

async function listModels(): Promise<ModelChoice[]> {
  const { models } = await daemonClient.call("agentSession.listModels");
  return models.map(({ provider, id, name, reasoning, providerName, custom }) => ({
    id: `${provider}/${id}`,
    name,
    reasoning,
    provider,
    ...(custom ? { custom, providerName } : {}),
  }));
}

async function listClaudeModels(): Promise<ModelChoice[]> {
  const { models } = await daemonClient.call("agent.listModels", { agentKind: "claude" });
  return models.map(({ id, name, reasoning }) => ({ id, name, reasoning, provider: "anthropic" }));
}
