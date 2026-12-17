import type { OverviewTimeRange } from "../../overviewTypes";

/** The overview charts' shared frame: the same height, axes, ticks and legend, so the two sit side by side evenly. */
export const OVERVIEW_CHART_HEIGHT = 240;

const RANGE_DAYS: Record<OverviewTimeRange, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

/** Every UTC day of the range, oldest first, as `YYYY-MM-DD`, so days without data still get a bar slot. */
export function getRangeDateKeys(timeRange: OverviewTimeRange): string[] {
  const now = new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = RANGE_DAYS[timeRange];
  return Array.from({ length: days }, (_, index) =>
    toUtcDateKey(new Date(todayUtcMs - (days - 1 - index) * 86_400_000)),
  );
}

/** The Monday of every UTC week the range touches, oldest first, as `YYYY-MM-DD`. */
export function getRangeWeekKeys(timeRange: OverviewTimeRange): string[] {
  const weeks = new Set<string>();
  for (const dateKey of getRangeDateKeys(timeRange)) {
    const day = new Date(`${dateKey}T00:00:00.000Z`);
    const sinceMonday = (day.getUTCDay() + 6) % 7;
    weeks.add(toUtcDateKey(new Date(day.getTime() - sinceMonday * 86_400_000)));
  }
  return [...weeks];
}

/** The UTC day a timestamp falls on, as `YYYY-MM-DD`. */
export function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** A day's axis label, such as "Dec 5". */
export function formatDayLabel(dateKey: string): string {
  return new Date(`${dateKey}T00:00:00.000Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** A token count short enough for an axis tick: "600K", "1.2M". */
export function formatAxisTokens(value: number | null): string {
  return compactNumber.format(value ?? 0);
}

/** The date axis both charts draw: a label every day for a week, every 5th day for a month, every 10th beyond. */
export function dayAxis(timeRange: OverviewTimeRange) {
  const step = RANGE_DAYS[timeRange] <= 7 ? 1 : RANGE_DAYS[timeRange] <= 30 ? 5 : 10;
  return {
    dataKey: "date",
    scaleType: "band" as const,
    valueFormatter: formatDayLabel,
    tickLabelStyle: { fontSize: 11 },
    tickLabelInterval: (_value: unknown, index: number) => index % step === 0,
  };
}

/** A line chart's date axis over dateKeys: a label on every point, or every other one when there are many. */
export function bucketAxis(dateKeys: string[]) {
  const step = dateKeys.length > 8 ? 2 : 1;
  return {
    data: dateKeys,
    scaleType: "point" as const,
    valueFormatter: formatDayLabel,
    tickLabelStyle: { fontSize: 11 },
    tickLabelInterval: (_value: unknown, index: number) => index % step === 0,
  };
}

/** The value axis both charts draw, with room for its labels. */
export function valueAxis(valueFormatter: (value: number | null) => string) {
  return { valueFormatter, width: 56, tickLabelStyle: { fontSize: 11 } };
}

/** Both charts put their legend in the same place. */
export const OVERVIEW_CHART_SLOT_PROPS = {
  legend: { position: { vertical: "top", horizontal: "end" } },
} as const;

export const OVERVIEW_CHART_MARGIN = { top: 8, right: 8, bottom: 8, left: 0 };
