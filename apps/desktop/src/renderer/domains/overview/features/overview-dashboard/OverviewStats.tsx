import { Box } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { StatCard } from "@renderer/ui/common/StatCard";
import { useTranslation } from "react-i18next";
import { useOverviewTokenUsage } from "../../hooks/useOverviewData";
import { formatUsd } from "./DailyCostChartView";

type TokenUnit = "B" | "M" | "K" | "raw";

/** One unit for all the token numbers, from the total, so they read against each other. */
function resolveUnit(total: number): TokenUnit {
  if (total >= 1_000_000_000) return "B";
  if (total >= 1_000_000) return "M";
  if (total >= 1_000) return "K";
  return "raw";
}

function formatTokensInUnit(value: number, unit: TokenUnit): string {
  if (unit === "B") return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (unit === "M") return `${(value / 1_000_000).toFixed(2)}M`;
  if (unit === "K") return `${(value / 1_000).toFixed(2)}K`;
  return String(value);
}

/** The range's totals in one row above the charts: tokens, cached and uncached, cost, turns and tool calls. */
export function OverviewStats() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { data } = useOverviewTokenUsage();
  const grandTotal = data?.grandTotal ?? 0;
  const cachedTotal = (data?.cachedTotal ?? 0) + (data?.cachedWriteTotal ?? 0);
  const unit = resolveUnit(grandTotal);
  const cachedPercent = grandTotal > 0 ? ((cachedTotal / grandTotal) * 100).toFixed(1) : "0";

  return (
    <Box
      data-testid="overview-stats"
      sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 2 }}
    >
      <StatCard label={t("overview.tokenUsage.total")} value={formatTokensInUnit(grandTotal, unit)} />
      <StatCard
        label={t("overview.tokenUsage.cached")}
        value={`${formatTokensInUnit(cachedTotal, unit)} (${cachedPercent}%)`}
        color={theme.palette.success.main}
      />
      <StatCard
        label={t("overview.tokenUsage.uncached")}
        value={formatTokensInUnit(data?.uncachedTotal ?? 0, unit)}
        color={theme.palette.warning.main}
      />
      <StatCard label={t("overview.dailyCost.total")} value={formatUsd(data?.totalCostUsd ?? 0)} />
      <StatCard label={t("overview.tokenUsage.turns")} value={data?.turnTotal ?? 0} />
      <StatCard label={t("overview.tokenUsage.toolCalls")} value={data?.toolCallTotal ?? 0} />
    </Box>
  );
}
