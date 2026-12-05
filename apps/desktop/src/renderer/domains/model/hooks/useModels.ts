import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { type ModelChoice, modelQueries } from "../queries/modelQueries";

const NO_MODELS: ModelChoice[] = [];

/** The models the user can choose from for what the Yishan agent runs. */
export function useModels() {
  const { data = NO_MODELS, isPending, error } = useQuery(modelQueries.list(useQueryScope()));
  return { models: data, isLoading: isPending, error };
}
