import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";
import type { OverviewQueryParams, OverviewWorkspaceInsightsResult } from "@yishan-io/core/daemon/generated";
import type { OverviewTimeRange } from "../overviewTypes";

/** The Overview filters the user picks; they and the scope key every query. */
export type OverviewFilters = {
  range: OverviewTimeRange;
  projectId: string | undefined;
};

/** The dashboard shows daily buckets; the daemon also supports "hour". */
const TOKEN_USAGE_GRANULARITY = "day";

/** Memory use is read by the day over a week, and by the week over longer ranges. */
export type MemoryGranularity = "day" | "week";

export function memoryGranularity(range: OverviewTimeRange): MemoryGranularity {
  return range === "7d" ? "day" : "week";
}

export const overviewKeys = {
  all: (scope: QueryScope) => [scope, "overview"] as const,
  tokenUsage: (scope: QueryScope, filters: OverviewFilters) =>
    [...overviewKeys.all(scope), "token-usage", filters] as const,
  modelBreakdown: (scope: QueryScope, filters: OverviewFilters) =>
    [...overviewKeys.all(scope), "model-breakdown", filters] as const,
  workspaceInsights: (scope: QueryScope, filters: OverviewFilters) =>
    [...overviewKeys.all(scope), "workspace-insights", filters] as const,
  memoryUsage: (scope: QueryScope, filters: OverviewFilters) =>
    [...overviewKeys.all(scope), "memory-usage", filters] as const,
  projects: (scope: QueryScope, range: OverviewTimeRange) => [...overviewKeys.all(scope), "projects", range] as const,
};

/** Overview reads this device's daemon database. An omitted project means every project. */
function toDaemonQuery(filters: OverviewFilters): OverviewQueryParams {
  return {
    range: filters.range,
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
  };
}

export const overviewQueries = {
  tokenUsage: (scope: QueryScope, filters: OverviewFilters) =>
    queryOptions({
      queryKey: overviewKeys.tokenUsage(scope, filters),
      queryFn: () =>
        daemonClient.call("overview.tokenUsage", {
          ...toDaemonQuery(filters),
          granularity: TOKEN_USAGE_GRANULARITY,
        }),
    }),
  modelBreakdown: (scope: QueryScope, filters: OverviewFilters) =>
    queryOptions({
      queryKey: overviewKeys.modelBreakdown(scope, filters),
      queryFn: () => daemonClient.call("overview.modelBreakdown", toDaemonQuery(filters)),
    }),
  workspaceInsights: (scope: QueryScope, filters: OverviewFilters) =>
    queryOptions({
      queryKey: overviewKeys.workspaceInsights(scope, filters),
      queryFn: () => daemonClient.call("overview.workspaceInsights", toDaemonQuery(filters)),
    }),
  /** Memory injected at session starts and memory tool calls, per day or week and agent. */
  memoryUsage: (scope: QueryScope, filters: OverviewFilters) =>
    queryOptions({
      queryKey: overviewKeys.memoryUsage(scope, filters),
      queryFn: () =>
        daemonClient.call("overview.memoryUsage", {
          ...toDaemonQuery(filters),
          granularity: memoryGranularity(filters.range),
        }),
    }),
  /** IDs of the projects with usage in range. */
  projects: (scope: QueryScope, range: OverviewTimeRange) =>
    queryOptions({
      queryKey: overviewKeys.projects(scope, range),
      queryFn: () => daemonClient.call("overview.projects", { range }),
    }),
};

/** The daemon only knows project IDs; display names come from the loaded project list. */
export function withProjectNames(
  insights: OverviewWorkspaceInsightsResult,
  projects: ReadonlyArray<{ id: string; name: string }>,
): OverviewWorkspaceInsightsResult {
  const namesById = new Map(projects.map((project) => [project.id, project.name]));
  const resolve = <T extends { projectId: string; projectName: string }>(item: T): T => ({
    ...item,
    projectName: namesById.get(item.projectId) || item.projectName || item.projectId,
  });
  return {
    ...insights,
    lastClosedWorkspaces: insights.lastClosedWorkspaces.map(resolve),
    topPrimaryWorkspaces: insights.topPrimaryWorkspaces.map(resolve),
  };
}
