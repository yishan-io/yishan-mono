import { projectStore } from "@renderer/domains/project";
import { useQueryScope } from "@renderer/domains/session";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { type OverviewFilters, overviewQueries, withProjectNames } from "../queries/overviewQueries";
import { overviewStore } from "../state/overviewStore";

function useOverviewFilters(): OverviewFilters {
  const range = overviewStore((state) => state.timeRange);
  const projectId = overviewStore((state) => state.selectedProjectId);
  return useMemo(() => ({ range, projectId }), [range, projectId]);
}

/** Token usage series and totals for the current filters. */
export function useOverviewTokenUsage() {
  return useQuery(overviewQueries.tokenUsage(useQueryScope(), useOverviewFilters()));
}

/** Per-model token breakdown for the current filters. */
export function useOverviewModelBreakdown() {
  return useQuery(overviewQueries.modelBreakdown(useQueryScope(), useOverviewFilters()));
}

/** Workspace insights with project names resolved from the project list. */
export function useOverviewWorkspaceInsights() {
  const query = useQuery(overviewQueries.workspaceInsights(useQueryScope(), useOverviewFilters()));
  const projects = projectStore((state) => state.projects);
  const data = useMemo(() => (query.data ? withProjectNames(query.data, projects) : undefined), [query.data, projects]);
  return { ...query, data };
}
