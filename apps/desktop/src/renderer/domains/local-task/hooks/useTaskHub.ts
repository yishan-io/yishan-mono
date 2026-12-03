import { useQueryScope } from "@renderer/domains/session";
import type { LocalTaskListParams } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { LocalTaskLoadState } from "../queries/localTaskQueries";
import { localTaskQueries } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";

const NO_FILTERS: LocalTaskListParams = {};
const NO_PROJECTION = { tasks: [], projectsById: {} };

/** The Task Hub filters, search text and the list they select. */
export function useTaskHub() {
  const scope = useQueryScope();
  const searchQuery = localTaskStore((state) => state.hubSearchQuery);
  const filtersQuery = useQuery(localTaskQueries.hubFilters(scope));
  const filters = filtersQuery.data ?? NO_FILTERS;
  const hubQuery = useQuery({
    ...localTaskQueries.hub(scope, filters, searchQuery.trim()),
    enabled: filtersQuery.isSuccess,
    // A new search or filter keeps the current list on screen until its result arrives.
    placeholderData: keepPreviousData,
  });
  const failedQuery = filtersQuery.isError ? filtersQuery : hubQuery.isError ? hubQuery : undefined;
  const loadState: LocalTaskLoadState = failedQuery ? "error" : hubQuery.data ? "loaded" : "loading";
  return {
    filters,
    searchQuery,
    tasks: (hubQuery.data ?? NO_PROJECTION).tasks,
    projectDisplayById: (hubQuery.data ?? NO_PROJECTION).projectsById,
    loadState,
    error: failedQuery ? getErrorMessage(failedQuery.error) : null,
    refetch: () => (filtersQuery.isError ? filtersQuery.refetch() : hubQuery.refetch()),
  };
}
