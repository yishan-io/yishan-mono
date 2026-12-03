import { useQueryScope } from "@renderer/domains/session";
import type { ModelInfo } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { modelQueries } from "../queries/modelQueries";

const NO_MODELS: ModelInfo[] = [];

/** The models the user can choose from. */
export function useModels() {
  const { data = NO_MODELS, isPending, error } = useQuery(modelQueries.list(useQueryScope()));
  return { models: data, isLoading: isPending, error };
}
