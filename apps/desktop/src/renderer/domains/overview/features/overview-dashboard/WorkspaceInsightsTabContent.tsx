import { Box, Typography } from "@mui/material";
import { StatCard } from "@renderer/ui/common/StatCard";
import { InsightsTable } from "@renderer/ui/workspace/InsightsTable";
import type { OverviewWorkspaceInsightsResult } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { LuArchive, LuClock, LuHistory } from "react-icons/lu";
import { formatTokens } from "./tokenFormatting";

type TranslateKey = (key: string) => string;

type WorkspaceInsightsTabContentProps = {
  insights: OverviewWorkspaceInsightsResult;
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
    <Typography variant="body2" color="textSecondary">
      {message}
    </Typography>
  );
}

/**
 * Renders the closed workspaces summary tiles and the most recently closed workspaces table.
 */
export function ClosedTabContent({ insights }: WorkspaceInsightsTabContentProps) {
  const { t } = useTranslation();

  return (
    <>
      <Box sx={{ display: "flex", gap: 2, mb: 2, flexWrap: "wrap" }}>
        <StatCard
          icon={<LuArchive size={18} style={{ opacity: 0.6 }} />}
          label={t("overview.workspaceInsights.closed")}
          value={insights.closedWorkspaceCount}
        />

        <StatCard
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
        <InsightsTable
          rows={insights.lastClosedWorkspaces}
          getRowId={(ws) => ws.id}
          columns={[
            { label: t("overview.workspaceInsights.project"), render: (ws) => ws.projectName },
            { label: t("overview.workspaceInsights.branch"), mono: true, render: (ws) => ws.branch || "-" },
            {
              label: t("overview.workspaceInsights.lifetime"),
              numeric: true,
              render: (ws) => formatHours(ws.lifetimeHours),
            },
            {
              label: t("overview.workspaceInsights.tokens"),
              numeric: true,
              render: (ws) => formatTokens(ws.totalTokens),
            },
            { label: t("overview.workspaceInsights.cost"), numeric: true, render: (ws) => formatUsd(ws.totalCostUsd) },
          ]}
        />
      )}
    </>
  );
}

/**
 * Renders the primary workspaces summary tiles and the top primary workspaces table.
 */
export function PrimaryTabContent({ insights }: WorkspaceInsightsTabContentProps) {
  const { t } = useTranslation();

  return (
    <>
      <Box sx={{ display: "flex", gap: 2, mb: 2, flexWrap: "wrap" }}>
        <StatCard
          icon={<LuArchive size={18} style={{ opacity: 0.6 }} />}
          label={t("overview.workspaceInsights.primaryCount")}
          value={insights.primaryWorkspaceCount}
        />

        <StatCard
          icon={<LuClock size={18} style={{ opacity: 0.6 }} />}
          label={t("overview.workspaceInsights.tokenUsage")}
          value={formatTokens(insights.primaryWorkspaceTokens)}
        />
      </Box>
      <InsightsListHeading label={t("overview.workspaceInsights.topPrimary")} />
      {insights.topPrimaryWorkspaces.length === 0 ? (
        <InsightsEmptyMessage message={t("overview.workspaceInsights.noPrimary")} />
      ) : (
        <InsightsTable
          rows={insights.topPrimaryWorkspaces}
          getRowId={(ws) => ws.id}
          columns={[
            { label: t("overview.workspaceInsights.project"), render: (ws) => ws.projectName },
            { label: t("overview.workspaceInsights.branch"), mono: true, render: (ws) => ws.branch || "-" },
            {
              label: t("overview.workspaceInsights.tokens"),
              numeric: true,
              render: (ws) => formatTokens(ws.totalTokens),
            },
            { label: t("overview.workspaceInsights.cost"), numeric: true, render: (ws) => formatUsd(ws.totalCostUsd) },
          ]}
        />
      )}
    </>
  );
}
