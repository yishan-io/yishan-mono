import { call } from "@renderer/rpc";
import type { OverviewModelBreakdownResult, OverviewQueryParams } from "@shared/contracts/generated/daemon";
import type {
  OverviewGranularity,
  OverviewTimeRange,
  OverviewTokenUsageResponse,
  WorkspaceInsightsResult,
} from "./overviewDaemonTypes";

/** Scope for one local Overview read; empty IDs mean every project/organization on this device. */
export type OverviewQuery = Omit<OverviewQueryParams, "range"> & { range: OverviewTimeRange };

/** Leaves out empty optional scope fields so the daemon sees "no restriction". */
function toParams({ projectId, organizationId, ...rest }: OverviewQuery & { granularity?: OverviewGranularity }) {
  return { ...rest, ...(projectId ? { projectId } : {}), ...(organizationId ? { organizationId } : {}) };
}

// Daemon boundary for per-device Overview analytics (`overview.*`); results are trusted as typed.

export function getOverviewTokenUsage(
  query: OverviewQuery & { granularity: OverviewGranularity },
): Promise<OverviewTokenUsageResponse> {
  return call("overview.tokenUsage", toParams(query));
}

export function getOverviewModelBreakdown(query: OverviewQuery): Promise<OverviewModelBreakdownResult> {
  return call("overview.modelBreakdown", toParams(query));
}

export function getOverviewWorkspaceInsights(query: OverviewQuery): Promise<WorkspaceInsightsResult> {
  return call("overview.workspaceInsights", toParams(query));
}
