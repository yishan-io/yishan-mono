import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";
import { thinkingLevelMapFromLevels } from "@yishan-io/core/agentChat";
import type { ModelInfo } from "@yishan-io/core/daemon/generated";

/** A model to choose, under its full "provider/model" id. A custom endpoint's model carries the endpoint's name. */
export type ModelChoice = ModelInfo & {
  provider?: string;
  providerName?: string;
  custom?: boolean;
  /** The provider's value for a level whose name differs from the canonical one. */
  thinkingLevelLabels?: Record<string, string>;
};

/** How long Claude Code's models are kept before they are asked again; the daemon caches them as long. */
const CLAUDE_MODELS_STALE_MS = 5 * 60 * 1000;

/** Whose models: the Yishan agent's, or Claude Code's. */
export type ModelAgent = "ys" | "claude";

export const modelKeys = {
  list: (scope: QueryScope, agent: ModelAgent = "ys") => [scope, "models", agent] as const,
};

export const modelQueries = {
  /**
   * The models an agent can run. The Yishan agent's follow the signed-in providers, which also change outside
   * the app: always re-read. Claude Code's are what the installed CLI offers, which changes when it updates; the
   * daemon keeps them for a few minutes.
   */
  list: (scope: QueryScope, agent: ModelAgent = "ys") =>
    queryOptions({
      queryKey: modelKeys.list(scope, agent),
      queryFn: agent === "claude" ? listClaudeModels : listModels,
      staleTime: agent === "claude" ? CLAUDE_MODELS_STALE_MS : 0,
      networkMode: "always",
    }),
};

async function listModels(): Promise<ModelChoice[]> {
  const { models } = await daemonClient.call("agentSession.listModels");
  return models.map(({ provider, id, name, reasoning, providerName, custom, thinkingLevels, thinkingLevelLabels }) => ({
    id: `${provider}/${id}`,
    name,
    reasoning,
    provider,
    ...(custom ? { custom, providerName } : {}),
    ...(thinkingLevels ? { thinkingLevelMap: thinkingLevelMapFromLevels(thinkingLevels) } : {}),
    ...(thinkingLevelLabels ? { thinkingLevelLabels } : {}),
  }));
}

async function listClaudeModels(): Promise<ModelChoice[]> {
  const { models } = await daemonClient.call("agent.listModels", { agentKind: "claude" });
  return models.map(({ id, name, reasoning }) => ({ id, name, reasoning, provider: "anthropic" }));
}
