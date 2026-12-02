import type { QueryScope } from "@renderer/domains/session";
import type { OverviewWorkspaceInsightsResult } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";
import {
  type OverviewQuery,
  getOverviewModelBreakdown,
  getOverviewTokenUsage,
  getOverviewWorkspaceInsights,
} from "../daemon/overviewDaemonProcedures";
import type { OverviewTimeRange } from "../daemon/overviewDaemonTypes";

/** The Overview filters the user picks; they and the scope key every query. */
export type OverviewFilters = {
  range: OverviewTimeRange;
  projectId: string | undefined;
};

/** The dashboard shows daily buckets; the daemon also supports "hour". */
const TOKEN_USAGE_GRANULARITY = "day";

export const overviewKeys = {
  all: (scope: QueryScope) => [scope, "overview"] as const,
  tokenUsage: (scope: QueryScope, filters: OverviewFilters) =>
    [...overviewKeys.all(scope), "token-usage", filters] as const,
  modelBreakdown: (scope: QueryScope, filters: OverviewFilters) =>
    [...overviewKeys.all(scope), "model-breakdown", filters] as const,
  workspaceInsights: (scope: QueryScope, filters: OverviewFilters) =>
    [...overviewKeys.all(scope), "workspace-insights", filters] as const,
};

/**
 * Overview reads this device's daemon database, so no organization is
 * required; when one is selected the aggregates are limited to it.
 */
function toDaemonQuery(scope: QueryScope, filters: OverviewFilters): OverviewQuery {
  return {
    range: filters.range,
    projectId: filters.projectId,
    organizationId: scope.organizationId ?? undefined,
  };
}

export const overviewQueries = {
  tokenUsage: (scope: QueryScope, filters: OverviewFilters) =>
    queryOptions({
      queryKey: overviewKeys.tokenUsage(scope, filters),
      queryFn: () => getOverviewTokenUsage({ ...toDaemonQuery(scope, filters), granularity: TOKEN_USAGE_GRANULARITY }),
    }),
  modelBreakdown: (scope: QueryScope, filters: OverviewFilters) =>
    queryOptions({
      queryKey: overviewKeys.modelBreakdown(scope, filters),
      queryFn: () => getOverviewModelBreakdown(toDaemonQuery(scope, filters)),
    }),
  workspaceInsights: (scope: QueryScope, filters: OverviewFilters) =>
    queryOptions({
      queryKey: overviewKeys.workspaceInsights(scope, filters),
      queryFn: () => getOverviewWorkspaceInsights(toDaemonQuery(scope, filters)),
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
