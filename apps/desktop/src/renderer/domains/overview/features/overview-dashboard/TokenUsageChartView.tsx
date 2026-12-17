import { alpha, useTheme } from "@mui/material/styles";
import { BarChart } from "@mui/x-charts/BarChart";
import { ChartCard } from "@renderer/ui/common/ChartCard";
import type { OverviewTokenUsageSeriesItem } from "@yishan-io/core/daemon/generated";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useOverviewTokenUsage } from "../../hooks/useOverviewData";
import { overviewStore } from "../../state/overviewStore";
import {
  dayAxis,
  formatAxisTokens,
  getRangeDateKeys,
  OVERVIEW_CHART_HEIGHT,
  OVERVIEW_CHART_MARGIN,
  OVERVIEW_CHART_SLOT_PROPS,
  toUtcDateKey,
  valueAxis,
} from "./overviewChartAxis";
import { formatTokens } from "./tokenFormatting";

const EMPTY_SERIES: OverviewTokenUsageSeriesItem[] = [];

/** Daily tokens over the range, cached and uncached stacked. The totals are in `OverviewStats`. */
export function TokenUsageChartView() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { data, isPending } = useOverviewTokenUsage();
  const timeRange = overviewStore((state) => state.timeRange);
  const series = data?.series ?? EMPTY_SERIES;

  const chartData = useMemo(() => {
    const byDateKey = new Map<string, { cachedTokens: number; uncachedTokens: number }>();
    for (const item of series) {
      const dateKey = toUtcDateKey(new Date(item.bucketStartUtc));
      const cached = item.cachedInputTokens + item.cachedWriteTokens;
      const uncached = Math.max(0, item.totalTokens - cached);
      const previous = byDateKey.get(dateKey) ?? { cachedTokens: 0, uncachedTokens: 0 };
      byDateKey.set(dateKey, {
        cachedTokens: previous.cachedTokens + cached,
        uncachedTokens: previous.uncachedTokens + uncached,
      });
    }
    return getRangeDateKeys(timeRange).map((date) => ({
      date,
      cachedTokens: byDateKey.get(date)?.cachedTokens ?? 0,
      uncachedTokens: byDateKey.get(date)?.uncachedTokens ?? 0,
    }));
  }, [series, timeRange]);

  return (
    <ChartCard
      title={t("overview.tokenUsage.title")}
      isLoading={isPending}
      loadingLabel={t("overview.tokenUsage.loading")}
      isEmpty={series.length === 0}
      emptyLabel={t("overview.tokenUsage.noData")}
    >
      <BarChart
        dataset={chartData}
        xAxis={[dayAxis(timeRange)]}
        yAxis={[valueAxis(formatAxisTokens)]}
        series={[
          {
            type: "bar",
            dataKey: "cachedTokens",
            stack: "total",
            label: t("overview.tokenUsage.cached"),
            // Cached tokens are the cheap part: a faint shade of the accent under the full one.
            color: alpha(theme.palette.primary.main, 0.35),
            valueFormatter: formatTokens,
          },
          {
            type: "bar",
            dataKey: "uncachedTokens",
            stack: "total",
            label: t("overview.tokenUsage.uncached"),
            color: theme.palette.primary.main,
            valueFormatter: formatTokens,
          },
        ]}
        slotProps={OVERVIEW_CHART_SLOT_PROPS}
        margin={OVERVIEW_CHART_MARGIN}
        height={OVERVIEW_CHART_HEIGHT}
      />
    </ChartCard>
  );
}
