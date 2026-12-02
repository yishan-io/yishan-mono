import { Box, Typography } from "@mui/material";
import { WorkspaceInsightsStatCard } from "@renderer/ui/common/WorkspaceInsightsStatCard";
import type { OverviewWorkspaceInsightsResult } from "@shared/contracts/generated/daemon";
import { LuArchive, LuClock, LuHistory } from "react-icons/lu";
import { WorkspaceInsightsTable } from "./WorkspaceInsightsTable";
import { formatTokens } from "./tokenFormatting";

type TranslateKey = (key: string) => string;

type WorkspaceInsightsTabContentProps = {
  insights: OverviewWorkspaceInsightsResult;
  t: TranslateKey;
};

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatHours(hours: number): string {
  if (hours < 1) {
    return `${Math.round(hours * 60)}m`;
  }

  if (hours < 24) {
    return `${hours.toFixed(1)}h`;
  }
  const days = Math.floor(hours / 24);
  const remainder = hours % 24;
  return remainder > 0 ? `${days}d ${remainder.toFixed(0)}h` : `${days}d`;
}

function formatUsd(totalCostUsd: number): string {
  return usdFormatter.format(totalCostUsd);
}

/**
 * Renders the history icon and caption above one workspace table.
 */
function InsightsListHeading({ label }: { label: string }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mb: 1 }}>
      <LuHistory size={14} style={{ opacity: 0.6 }} />
      <Typography
        variant="caption"
        sx={{
          color: "text.secondary",
          fontWeight: 600,
        }}
      >
        {label}
      </Typography>
    </Box>
  );
}

/**
 * Renders the empty-state message shown instead of a workspace table.
 */
function InsightsEmptyMessage({ message }: { message: string }) {
  return (
    <Typography
      variant="body2"
      sx={{
        color: "text.secondary",
      }}
    >
      {message}
    </Typography>
  );
}

/**
 * Renders the closed workspaces summary tiles and the most recently closed workspaces table.
 */
export function ClosedTabContent({ insights, t }: WorkspaceInsightsTabContentProps) {
  return (
    <>
      <Box sx={{ display: "flex", gap: 2, mb: 2, flexWrap: "wrap" }}>
        <WorkspaceInsightsStatCard
          icon={<LuArchive size={18} style={{ opacity: 0.6 }} />}
          label={t("overview.workspaceInsights.closed")}
          value={insights.closedWorkspaceCount}
        />

        <WorkspaceInsightsStatCard
          icon={<LuClock size={18} style={{ opacity: 0.6 }} />}
          label={t("overview.workspaceInsights.avgLifetime")}
          value={
            insights.averageLifetimeHours != null
              ? formatHours(insights.averageLifetimeHours)
              : t("overview.workspaceInsights.notAvailable")
          }
        />
      </Box>
      <InsightsListHeading label={t("overview.workspaceInsights.lastClosed")} />
      {insights.lastClosedWorkspaces.length === 0 ? (
        <InsightsEmptyMessage message={t("overview.workspaceInsights.noClosed")} />
      ) : (
        <WorkspaceInsightsTable
          projectLabel={t("overview.workspaceInsights.project")}
          branchLabel={t("overview.workspaceInsights.branch")}
          numericLabels={[
            t("overview.workspaceInsights.lifetime"),
            t("overview.workspaceInsights.tokens"),
            t("overview.workspaceInsights.cost"),
          ]}
          rows={insights.lastClosedWorkspaces.map((ws) => ({
            id: ws.id,
            projectName: ws.projectName,
            branch: ws.branch,
            numericValues: [formatHours(ws.lifetimeHours), formatTokens(ws.totalTokens), formatUsd(ws.totalCostUsd)],
          }))}
        />
      )}
    </>
  );
}

/**
 * Renders the primary workspaces summary tiles and the top primary workspaces table.
 */
export function PrimaryTabContent({ insights, t }: WorkspaceInsightsTabContentProps) {
  return (
    <>
      <Box sx={{ display: "flex", gap: 2, mb: 2, flexWrap: "wrap" }}>
        <WorkspaceInsightsStatCard
          icon={<LuArchive size={18} style={{ opacity: 0.6 }} />}
          label={t("overview.workspaceInsights.primaryCount")}
          value={insights.primaryWorkspaceCount}
        />

        <WorkspaceInsightsStatCard
          icon={<LuClock size={18} style={{ opacity: 0.6 }} />}
          label={t("overview.workspaceInsights.tokenUsage")}
          value={formatTokens(insights.primaryWorkspaceTokens)}
        />
      </Box>
      <InsightsListHeading label={t("overview.workspaceInsights.topPrimary")} />
      {insights.topPrimaryWorkspaces.length === 0 ? (
        <InsightsEmptyMessage message={t("overview.workspaceInsights.noPrimary")} />
      ) : (
        <WorkspaceInsightsTable
          projectLabel={t("overview.workspaceInsights.project")}
          branchLabel={t("overview.workspaceInsights.branch")}
          numericLabels={[t("overview.workspaceInsights.tokens"), t("overview.workspaceInsights.cost")]}
          rows={insights.topPrimaryWorkspaces.map((ws) => ({
            id: ws.id,
            projectName: ws.projectName,
            branch: ws.branch,
            numericValues: [formatTokens(ws.totalTokens), formatUsd(ws.totalCostUsd)],
          }))}
        />
      )}
    </>
  );
}
