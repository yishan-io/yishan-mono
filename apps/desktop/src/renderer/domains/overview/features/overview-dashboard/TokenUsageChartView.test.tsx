// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { overviewStore } from "../../state/overviewStore";
import { TokenUsageChartView } from "./TokenUsageChartView";

let chartDataset: unknown;

vi.mock("@mui/x-charts/BarChart", () => ({
  BarChart: ({ dataset }: { dataset: unknown }) => {
    chartDataset = dataset;
    return null;
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const tokenUsageQuery = vi.hoisted(() => ({ current: { isPending: false, data: undefined as unknown } }));

vi.mock("../../hooks/useOverviewData", () => ({
  useOverviewTokenUsage: () => tokenUsageQuery.current,
}));

function bucket(bucketStartUtc: string, totalTokens: number, cachedInputTokens: number, cachedWriteTokens = 0) {
  return {
    bucketStartUtc,
    totalTokens,
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens,
    cachedWriteTokens,
    turnCount: 0,
    toolCallCount: 0,
    totalCostUsd: 0,
  };
}

const initialOverviewState = overviewStore.getState();

describe("TokenUsageChartView", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-22T12:00:00.000Z"));
    chartDataset = undefined;
    overviewStore.setState({ timeRange: "7d" });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    overviewStore.setState(initialOverviewState, true);
  });

  it("stacks cached and uncached tokens per UTC day, adding up a day's buckets, with empty days at zero", () => {
    tokenUsageQuery.current = {
      isPending: false,
      data: {
        series: [
          bucket("2026-08-21T01:00:00.000Z", 500, 200, 100),
          bucket("2026-08-21T23:00:00.000Z", 100, 50),
          bucket("2026-08-22T03:00:00.000Z", 40, 0),
        ],
      },
    };

    render(<TokenUsageChartView />);

    expect(chartDataset).toEqual([
      { date: "2026-08-16", cachedTokens: 0, uncachedTokens: 0 },
      { date: "2026-08-17", cachedTokens: 0, uncachedTokens: 0 },
      { date: "2026-08-18", cachedTokens: 0, uncachedTokens: 0 },
      { date: "2026-08-19", cachedTokens: 0, uncachedTokens: 0 },
      { date: "2026-08-20", cachedTokens: 0, uncachedTokens: 0 },
      { date: "2026-08-21", cachedTokens: 350, uncachedTokens: 250 },
      { date: "2026-08-22", cachedTokens: 0, uncachedTokens: 40 },
    ]);
  });
});
