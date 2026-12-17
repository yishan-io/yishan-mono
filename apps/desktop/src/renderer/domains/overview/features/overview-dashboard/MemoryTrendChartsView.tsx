import { Box } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { LineChart } from "@mui/x-charts/LineChart";
import { ChartCard } from "@renderer/ui/common/ChartCard";
import type { OverviewMemoryBucket } from "@yishan-io/core/daemon/generated";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useOverviewMemoryUsage } from "../../hooks/useOverviewData";
import { memoryGranularity } from "../../queries/overviewQueries";
import { overviewStore } from "../../state/overviewStore";
import { agentLabel } from "./agentLabel";
import { MEMORY_TREND_AGENTS, type MemoryTrendPoint, memoryTrendPoints } from "./memoryUsageRows";
import {
  bucketAxis,
  formatAxisTokens,
  getRangeDateKeys,
  getRangeWeekKeys,
  OVERVIEW_CHART_HEIGHT,
  OVERVIEW_CHART_MARGIN,
  OVERVIEW_CHART_SLOT_PROPS,
  valueAxis,
} from "./overviewChartAxis";
import { formatTokens } from "./tokenFormatting";

const EMPTY_BUCKETS: OverviewMemoryBucket[] = [];

const formatCalls = (value: number | null) => (value === null ? "–" : value.toFixed(1));

type TrendChartProps = {
  title: string;
  points: MemoryTrendPoint[];
  value: (point: MemoryTrendPoint) => MemoryTrendPoint["injected"];
  format: (value: number | null) => string;
  axisFormat: (value: number | null) => string;
  isLoading: boolean;
};

/** One line per agent over the range; a day or week without data is a gap. */
function TrendChart({ title, points, value, format, axisFormat, isLoading }: TrendChartProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = { ys: theme.palette.primary.main, claude: theme.palette.info.main };
  const isEmpty = points.every((point) => MEMORY_TREND_AGENTS.every((agent) => value(point)[agent] === null));
  return (
    <ChartCard
      title={title}
      isLoading={isLoading}
      loadingLabel={t("overview.memory.loading")}
      isEmpty={isEmpty}
      emptyLabel={t("overview.memory.noData")}
    >
      <LineChart
        xAxis={[bucketAxis(points.map((point) => point.date))]}
        yAxis={[valueAxis(axisFormat)]}
        series={MEMORY_TREND_AGENTS.map((agent) => ({
          type: "line" as const,
          data: points.map((point) => value(point)[agent]),
          label: agentLabel(t, agent),
          color: colors[agent],
          valueFormatter: format,
        }))}
        slotProps={OVERVIEW_CHART_SLOT_PROPS}
        margin={OVERVIEW_CHART_MARGIN}
        height={OVERVIEW_CHART_HEIGHT}
      />
    </ChartCard>
  );
}

/** The memory trends: tokens each session start injected, and memory tool calls per session, per agent. */
export function MemoryTrendChartsView() {
  const { t } = useTranslation();
  const { data, isPending } = useOverviewMemoryUsage();
  const timeRange = overviewStore((state) => state.timeRange);
  const buckets = data?.buckets ?? EMPTY_BUCKETS;
  const points = useMemo(() => {
    const keys = memoryGranularity(timeRange) === "day" ? getRangeDateKeys(timeRange) : getRangeWeekKeys(timeRange);
    return memoryTrendPoints(buckets, keys);
  }, [buckets, timeRange]);

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
        columnGap: 4,
        rowGap: 3,
        mb: 3,
      }}
    >
      <TrendChart
        title={t("overview.memory.injectedTrend")}
        points={points}
        value={(point) => point.injected}
        format={(value) => (value === null ? "–" : formatTokens(Math.round(value)))}
        axisFormat={formatAxisTokens}
        isLoading={isPending}
      />
      <TrendChart
        title={t("overview.memory.callsTrend")}
        points={points}
        value={(point) => point.calls}
        format={formatCalls}
        axisFormat={formatCalls}
        isLoading={isPending}
      />
    </Box>
  );
}
