import { useQueryScope } from "@renderer/domains/session";
import { useProjects } from "@renderer/domains/workspace";
import { useQuery } from "@tanstack/react-query";
import type { ProjectWithWorkspaces } from "@yishan-io/core/daemon/generated";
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

/** Daily or weekly memory use per agent for the current filters. */
export function useOverviewMemoryUsage() {
  return useQuery(overviewQueries.memoryUsage(useQueryScope(), useOverviewFilters()));
}

/** Workspace insights with project names resolved from the project list. */
export function useOverviewWorkspaceInsights() {
  const query = useQuery(overviewQueries.workspaceInsights(useQueryScope(), useOverviewFilters()));
  const projects = useProjects();
  const data = useMemo(() => (query.data ? withProjectNames(query.data, projects) : undefined), [query.data, projects]);
  return { ...query, data };
}

/**
 * The projects the project filter offers: those with usage in the time range, plus the
 * selected one so the current choice never vanishes from the list.
 */
export function useOverviewProjectOptions(): ProjectWithWorkspaces[] {
  const range = overviewStore((state) => state.timeRange);
  const selectedProjectId = overviewStore((state) => state.selectedProjectId);
  const { data } = useQuery(overviewQueries.projects(useQueryScope(), range));
  const projects = useProjects();
  return useMemo(() => {
    const used = new Set(data?.projectIds ?? []);
    return projects.filter((project) => used.has(project.id) || project.id === selectedProjectId);
  }, [data, projects, selectedProjectId]);
}
