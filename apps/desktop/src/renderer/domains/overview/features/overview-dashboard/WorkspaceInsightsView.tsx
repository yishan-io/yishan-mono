import { Box, Typography } from "@mui/material";
import { InsightsTable } from "@renderer/ui/workspace/InsightsTable";
import type { OverviewWorkspaceInsightsResult } from "@yishan-io/core/daemon/generated";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useOverviewWorkspaceInsights } from "../../hooks/useOverviewData";
import { formatUsd } from "./DailyCostChartView";
import { OverviewProjectLabel } from "./OverviewProjectLabel";
import { SECTION_TITLE_SX } from "./sectionTitle";
import { formatTokens } from "./tokenFormatting";

function formatHours(hours: number): string {
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  if (hours < 24) return `${hours.toFixed(1)}h`;
  const days = Math.floor(hours / 24);
  const remainder = hours % 24;
  return remainder > 0 ? `${days}d ${remainder.toFixed(0)}h` : `${days}d`;
}

type CardProps = {
  title: string;
  /** The card's totals, one line of small text after the title. */
  summary: (insights: OverviewWorkspaceInsightsResult) => string;
  /** The table, or the empty message when there are no rows. */
  children: (insights: OverviewWorkspaceInsightsResult) => ReactNode;
};

/** One workspace-insights card: its title and totals on one line, then its table. */
function InsightsCard({ title, summary, children }: CardProps) {
  const { t } = useTranslation();
  const { data, isPending } = useOverviewWorkspaceInsights();

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "baseline", gap: 1.5, mb: 1, flexWrap: "wrap" }}>
        <Typography variant="overline" component="h3" sx={{ ...SECTION_TITLE_SX, mb: 0 }}>
          {title}
        </Typography>
        {data ? (
          <Typography variant="caption" color="textSecondary">
            {summary(data)}
          </Typography>
        ) : null}
      </Box>
      {data ? (
        children(data)
      ) : (
        <InsightsMessage>
          {isPending ? t("overview.workspaceInsights.loading") : t("overview.workspaceInsights.noData")}
        </InsightsMessage>
      )}
    </Box>
  );
}

function InsightsMessage({ children }: { children: ReactNode }) {
  return (
    <Typography variant="body2" color="textSecondary">
      {children}
    </Typography>
  );
}

/** The workspaces closed in the range: how many and how long they lived, then the last ten. */
export function ClosedWorkspacesView() {
  const { t } = useTranslation();
  return (
    <InsightsCard
      title={t("overview.workspaceInsights.closedTitle")}
      summary={(insights) =>
        t("overview.workspaceInsights.closedSummary", {
          count: insights.closedWorkspaceCount,
          lifetime:
            insights.averageLifetimeHours != null
              ? formatHours(insights.averageLifetimeHours)
              : t("overview.workspaceInsights.notAvailable"),
        })
      }
    >
      {(insights) =>
        insights.lastClosedWorkspaces.length === 0 ? (
          <InsightsMessage>{t("overview.workspaceInsights.noClosed")}</InsightsMessage>
        ) : (
          <InsightsTable
            rows={insights.lastClosedWorkspaces}
            getRowId={(ws) => ws.id}
            columns={[
              {
                label: t("overview.workspaceInsights.project"),
                render: (ws) => <OverviewProjectLabel projectId={ws.projectId} name={ws.projectName} />,
              },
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
              {
                label: t("overview.workspaceInsights.cost"),
                numeric: true,
                render: (ws) => formatUsd(ws.totalCostUsd),
              },
            ]}
          />
        )
      }
    </InsightsCard>
  );
}

/** The primary workspaces: how many and their tokens, then the busiest ones. */
export function PrimaryWorkspacesView() {
  const { t } = useTranslation();
  return (
    <InsightsCard
      title={t("overview.workspaceInsights.primaryTitle")}
      summary={(insights) =>
        t("overview.workspaceInsights.primarySummary", {
          count: insights.primaryWorkspaceCount,
          tokens: formatTokens(insights.primaryWorkspaceTokens),
        })
      }
    >
      {(insights) =>
        insights.topPrimaryWorkspaces.length === 0 ? (
          <InsightsMessage>{t("overview.workspaceInsights.noPrimary")}</InsightsMessage>
        ) : (
          <InsightsTable
            rows={insights.topPrimaryWorkspaces}
            getRowId={(ws) => ws.id}
            columns={[
              {
                label: t("overview.workspaceInsights.project"),
                render: (ws) => <OverviewProjectLabel projectId={ws.projectId} name={ws.projectName} />,
              },
              { label: t("overview.workspaceInsights.branch"), mono: true, render: (ws) => ws.branch || "-" },
              {
                label: t("overview.workspaceInsights.tokens"),
                numeric: true,
                render: (ws) => formatTokens(ws.totalTokens),
              },
              {
                label: t("overview.workspaceInsights.cost"),
                numeric: true,
                render: (ws) => formatUsd(ws.totalCostUsd),
              },
            ]}
          />
        )
      }
    </InsightsCard>
  );
}
