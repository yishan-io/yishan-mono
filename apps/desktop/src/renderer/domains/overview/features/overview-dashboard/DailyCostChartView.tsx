import { BarChart } from "@mui/x-charts/BarChart";
import { ChartCard, Stat } from "@renderer/ui/common/ChartCard";
import type { OverviewTokenUsageSeriesItem } from "@shared/contracts/generated/daemon";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { OverviewTimeRange } from "../../daemon/overviewDaemonTypes";
import { useOverviewTokenUsage } from "../../hooks/useOverviewData";
import { overviewStore } from "../../state/overviewStore";

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatUsd(value: number | null): string {
  return usdFormatter.format(value ?? 0);
}

function formatUtcDate(utcDate: Date): string {
  return utcDate.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const RANGE_DAYS: Record<OverviewTimeRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

function getUtcDateKey(utcDate: Date): string {
  return utcDate.toISOString().slice(0, 10);
}

function generateDateRange(days: number): string[] {
  const dates: string[] = [];
  const now = new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  for (let offset = days - 1; offset >= 0; offset--) {
    dates.push(getUtcDateKey(new Date(todayUtcMs - offset * 86_400_000)));
  }

  return dates;
}

const EMPTY_SERIES: OverviewTokenUsageSeriesItem[] = [];

export function DailyCostChartView() {
  const { t } = useTranslation();
  const { data, isPending } = useOverviewTokenUsage();
  const timeRange = overviewStore((state) => state.timeRange);
  const series = data?.series ?? EMPTY_SERIES;
  const totalCostUsd = data?.totalCostUsd ?? 0;

  const chartData = useMemo(() => {
    const costByDateKey = new Map<string, number>();
    for (const bucket of series) {
      const dateKey = getUtcDateKey(new Date(bucket.bucketStartUtc));
      costByDateKey.set(dateKey, (costByDateKey.get(dateKey) ?? 0) + bucket.totalCostUsd);
    }

    return generateDateRange(RANGE_DAYS[timeRange]).map((dateKey) => ({
      date: formatUtcDate(new Date(`${dateKey}T00:00:00.000Z`)),
      costUsd: costByDateKey.get(dateKey) ?? 0,
    }));
  }, [series, timeRange]);

  return (
    <ChartCard
      title={t("overview.dailyCost.title")}
      isLoading={isPending}
      loadingLabel={t("overview.dailyCost.loading")}
      isEmpty={series.length === 0}
      emptyLabel={t("overview.dailyCost.noData")}
      stats={<Stat label={t("overview.dailyCost.total")} value={usdFormatter.format(totalCostUsd)} />}
    >
      <BarChart
        dataset={chartData}
        xAxis={[
          {
            dataKey: "date",
            scaleType: "band",
            tickLabelStyle: { fontSize: 11 },
          },
        ]}
        yAxis={[{ valueFormatter: formatUsd, tickLabelStyle: { fontSize: 11 } }]}
        series={[
          {
            type: "bar",
            dataKey: "costUsd",
            label: t("overview.dailyCost.cost"),
            valueFormatter: formatUsd,
          },
        ]}
        margin={{ top: 8, right: 8, bottom: 24, left: 60 }}
        height={240}
      />
    </ChartCard>
  );
}
