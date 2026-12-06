import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { type ModelAgent, type ModelChoice, modelQueries } from "../queries/modelQueries";

const NO_MODELS: ModelChoice[] = [];

/** The models the user can choose from for what the agent runs: the Yishan agent by default, or Claude Code. */
export function useModels(agent: ModelAgent = "ys") {
  const { data = NO_MODELS, isPending, error } = useQuery(modelQueries.list(useQueryScope(), agent));
  return { models: data, isLoading: isPending, error };
}
