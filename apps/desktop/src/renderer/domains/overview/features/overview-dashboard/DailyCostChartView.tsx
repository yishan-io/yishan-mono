import { useTheme } from "@mui/material/styles";
import { BarChart } from "@mui/x-charts/BarChart";
import { ChartCard } from "@renderer/ui/common/ChartCard";
import type { OverviewTokenUsageSeriesItem } from "@shared/contracts/generated/daemon";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useOverviewTokenUsage } from "../../hooks/useOverviewData";
import { overviewStore } from "../../state/overviewStore";
import {
  OVERVIEW_CHART_HEIGHT,
  OVERVIEW_CHART_MARGIN,
  OVERVIEW_CHART_SLOT_PROPS,
  dayAxis,
  getRangeDateKeys,
  toUtcDateKey,
  valueAxis,
} from "./overviewChartAxis";

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats a dollar amount with cents: "$0.61". */
export function formatUsd(value: number | null): string {
  return usdFormatter.format(value ?? 0);
}

const EMPTY_SERIES: OverviewTokenUsageSeriesItem[] = [];

/** Cost per UTC day over the range. The total is in `OverviewStats`. */
export function DailyCostChartView() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { data, isPending } = useOverviewTokenUsage();
  const timeRange = overviewStore((state) => state.timeRange);
  const series = data?.series ?? EMPTY_SERIES;

  const chartData = useMemo(() => {
    const costByDateKey = new Map<string, number>();
    for (const bucket of series) {
      const dateKey = toUtcDateKey(new Date(bucket.bucketStartUtc));
      costByDateKey.set(dateKey, (costByDateKey.get(dateKey) ?? 0) + bucket.totalCostUsd);
    }
    return getRangeDateKeys(timeRange).map((date) => ({ date, costUsd: costByDateKey.get(date) ?? 0 }));
  }, [series, timeRange]);

  return (
    <ChartCard
      title={t("overview.dailyCost.title")}
      isLoading={isPending}
      loadingLabel={t("overview.dailyCost.loading")}
      isEmpty={series.length === 0}
      emptyLabel={t("overview.dailyCost.noData")}
    >
      <BarChart
        dataset={chartData}
        xAxis={[dayAxis(timeRange)]}
        yAxis={[valueAxis(formatUsd)]}
        series={[
          {
            type: "bar",
            dataKey: "costUsd",
            label: t("overview.dailyCost.cost"),
            color: theme.palette.primary.main,
            valueFormatter: formatUsd,
          },
        ]}
        slotProps={OVERVIEW_CHART_SLOT_PROPS}
        margin={OVERVIEW_CHART_MARGIN}
        height={OVERVIEW_CHART_HEIGHT}
      />
    </ChartCard>
  );
}
