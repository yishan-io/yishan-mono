import { BarChart } from "@mui/x-charts/BarChart";
import { ChartCard, Stat } from "@renderer/ui/common/ChartCard";
import type { OverviewTokenUsageSeriesItem } from "@shared/contracts/generated/daemon";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { OverviewTimeRange } from "../../daemon/overviewDaemonTypes";
import { useOverviewTokenUsage } from "../../hooks/useOverviewData";
import { overviewStore } from "../../state/overviewStore";
import { formatTokens } from "./tokenFormatting";

type TokenUnit = "B" | "M" | "K" | "raw";

function resolveUnit(total: number): TokenUnit {
  if (total >= 1_000_000_000) return "B";
  if (total >= 1_000_000) return "M";
  if (total >= 1_000) return "K";
  return "raw";
}

function formatTokensInUnit(value: number | null, unit: TokenUnit): string {
  if (value == null) return "0";
  if (unit === "B") return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (unit === "M") return `${(value / 1_000_000).toFixed(2)}M`;
  if (unit === "K") return `${(value / 1_000).toFixed(2)}K`;
  return String(value);
}

function formatUtcDate(utcDate: Date): string {
  return utcDate.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function parseBucketDate(dateStr: string): string {
  return formatUtcDate(new Date(dateStr));
}

const RANGE_DAYS: Record<OverviewTimeRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

function generateDateRange(days: number): string[] {
  const dates: string[] = [];
  const now = new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let i = days - 1; i >= 0; i--) {
    dates.push(formatUtcDate(new Date(todayUtcMs - i * 86_400_000)));
  }
  return dates;
}

const EMPTY_SERIES: OverviewTokenUsageSeriesItem[] = [];

export function TokenUsageChartView() {
  const { t } = useTranslation();
  const { data, isPending } = useOverviewTokenUsage();
  const timeRange = overviewStore((state) => state.timeRange);
  const series = data?.series ?? EMPTY_SERIES;
  const grandTotal = data?.grandTotal ?? 0;
  const cachedTotal = data?.cachedTotal ?? 0;
  const cachedWriteTotal = data?.cachedWriteTotal ?? 0;
  const uncachedTotal = data?.uncachedTotal ?? 0;
  const turnTotal = data?.turnTotal ?? 0;
  const toolCallTotal = data?.toolCallTotal ?? 0;

  const chartData = useMemo(() => {
    const dataByDate = new Map<string, { cachedTokens: number; uncachedTokens: number }>();
    for (const item of series) {
      const date = parseBucketDate(item.bucketStartUtc);
      const cached = item.cachedInputTokens + item.cachedWriteTokens;
      const uncached = Math.max(0, item.totalTokens - item.cachedInputTokens - item.cachedWriteTokens);
      dataByDate.set(date, { cachedTokens: cached, uncachedTokens: uncached });
    }

    const days = RANGE_DAYS[timeRange];
    const allDates = generateDateRange(days);

    return allDates.map((date) => {
      const entry = dataByDate.get(date);
      return {
        date,
        cachedTokens: entry?.cachedTokens ?? 0,
        uncachedTokens: entry?.uncachedTokens ?? 0,
      };
    });
  }, [series, timeRange]);

  const statUnit = resolveUnit(grandTotal);
  const cachedDisplayTotal = cachedTotal + cachedWriteTotal;
  const cachedPercentage = grandTotal > 0 ? ((cachedDisplayTotal / grandTotal) * 100).toFixed(1) : "0";

  return (
    <ChartCard
      title={t("overview.tokenUsage.title")}
      isLoading={isPending}
      loadingLabel={t("overview.tokenUsage.loading")}
      isEmpty={chartData.length === 0}
      emptyLabel={t("overview.tokenUsage.noData")}
      stats={
        <>
          <Stat label={t("overview.tokenUsage.total")} value={formatTokensInUnit(grandTotal, statUnit)} />
          <Stat
            label={t("overview.tokenUsage.cached")}
            value={`${formatTokensInUnit(cachedDisplayTotal, statUnit)} (${cachedPercentage}%)`}
            color="#4CAF50"
          />
          <Stat
            label={t("overview.tokenUsage.uncached")}
            value={formatTokensInUnit(uncachedTotal, statUnit)}
            color="#FF9800"
          />
          <Stat label={t("overview.tokenUsage.turns")} value={turnTotal} />
          <Stat label={t("overview.tokenUsage.toolCalls")} value={toolCallTotal} />
        </>
      }
    >
      <BarChart
        dataset={chartData}
        xAxis={[
          {
            dataKey: "date",
            scaleType: "band",
            tickLabelStyle: { fontSize: 11 },
            tickLabelInterval: (_value: unknown, index: number) => {
              const days = RANGE_DAYS[timeRange];
              const step = days <= 7 ? 1 : days <= 30 ? 5 : 10;
              return index % step === 0;
            },
          },
        ]}
        yAxis={[
          {
            valueFormatter: formatTokens,
            tickLabelStyle: { fontSize: 11 },
          },
        ]}
        series={[
          {
            type: "bar",
            dataKey: "cachedTokens",
            stack: "total",
            label: t("overview.tokenUsage.cached"),
            color: "#4CAF50",
            valueFormatter: formatTokens,
          },
          {
            type: "bar",
            dataKey: "uncachedTokens",
            stack: "total",
            label: t("overview.tokenUsage.uncached"),
            color: "#FF9800",
            valueFormatter: formatTokens,
          },
        ]}
        slotProps={{
          legend: {
            position: { vertical: "top", horizontal: "end" },
          },
        }}
        margin={{ top: 8, right: 8, bottom: 24, left: 50 }}
        height={240}
      />
    </ChartCard>
  );
}
