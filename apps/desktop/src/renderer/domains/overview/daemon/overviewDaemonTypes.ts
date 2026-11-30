import type {
  OverviewClosedWorkspaceItem,
  OverviewModelBreakdownItem,
  OverviewPrimaryWorkspaceItem,
  OverviewTokenUsageResult,
  OverviewTokenUsageSeriesItem,
  OverviewWorkspaceInsightsResult,
} from "@shared/contracts/generated/daemon";

/** One token-usage time-series bucket returned by the daemon. */
export type TokenUsageSeriesItem = OverviewTokenUsageSeriesItem;

/** Token-usage series and totals returned by the daemon. */
export type OverviewTokenUsageResponse = OverviewTokenUsageResult;

/** One model's usage returned by the daemon. */
export type ModelBreakdownItem = OverviewModelBreakdownItem;

/** One closed workspace returned by the daemon. */
export type ClosedWorkspaceItem = OverviewClosedWorkspaceItem;

/** One primary workspace returned by the daemon. */
export type PrimaryWorkspaceItem = OverviewPrimaryWorkspaceItem;

/** Workspace statistics returned by the daemon. */
export type WorkspaceInsightsResult = OverviewWorkspaceInsightsResult;

/** Time ranges offered by the Overview UI. */
export type OverviewTimeRange = "7d" | "30d" | "90d";

/** Bucket sizes offered by the Overview UI. */
export type OverviewGranularity = "hour" | "day";
