import { useQueryScope } from "@renderer/domains/session";
import { type ProjectOrFolder, useProjectsAndFolders } from "@renderer/domains/workspace";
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

/** Workspace insights with project names resolved from the project and folder list. */
export function useOverviewWorkspaceInsights() {
  const query = useQuery(overviewQueries.workspaceInsights(useQueryScope(), useOverviewFilters()));
  const projects = useProjectsAndFolders();
  const data = useMemo(() => (query.data ? withProjectNames(query.data, projects) : undefined), [query.data, projects]);
  return { ...query, data };
}

/**
 * The projects and local folders the project filter offers: those with usage in the time range, plus the
 * selected one so the current choice never vanishes from the list.
 */
export function useOverviewProjectOptions(): ProjectOrFolder[] {
  const range = overviewStore((state) => state.timeRange);
  const selectedProjectId = overviewStore((state) => state.selectedProjectId);
  const { data } = useQuery(overviewQueries.projects(useQueryScope(), range));
  const entries = useProjectsAndFolders();
  return useMemo(() => {
    const used = new Set(data?.projectIds ?? []);
    return entries.filter((entry) => used.has(entry.id) || entry.id === selectedProjectId);
  }, [data, entries, selectedProjectId]);
}
