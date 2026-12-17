// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { overviewStore } from "../../state/overviewStore";
import { MemoryUsageView } from "./MemoryUsageView";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const memoryQuery = vi.hoisted(() => ({ current: { isPending: false, data: undefined as unknown } }));

vi.mock("../../hooks/useOverviewData", () => ({
  useOverviewMemoryUsage: () => memoryQuery.current,
}));

vi.mock("./MemoryTrendChartsView", () => ({ MemoryTrendChartsView: () => <div>trend charts</div> }));

const WEEK = {
  bucketStartUtc: "2026-12-14T00:00:00Z",
  agent: "ys",
  renders: 2,
  sessions: 2,
  injectedTokens: 3_000,
  pinnedTokens: 0,
  userTokens: 1_000,
  projectTokens: 2_000,
  entriesShown: 40,
  entriesOmitted: 6,
  searches: 4,
  zeroHitSearches: 1,
  searchesThenRead: 2,
  reads: 2,
  saves: 1,
  failedCalls: 0,
};

describe("MemoryUsageView", () => {
  afterEach(() => {
    cleanup();
    memoryQuery.current = { isPending: false, data: undefined };
    overviewStore.getState().setTimeRange("7d");
  });

  it("lists each week's averages per session start and the tool shares", () => {
    memoryQuery.current = { isPending: false, data: { buckets: [WEEK] } };

    render(<MemoryUsageView />);

    expect(screen.getByText("trend charts")).toBeTruthy();
    expect(screen.getByText("overview.memory.day")).toBeTruthy();
    expect(screen.getByText("Dec 14")).toBeTruthy();
    expect(screen.getByText("1.5K")).toBeTruthy();
    expect(screen.getByText("3.0")).toBeTruthy();
    expect(screen.getByText("3.5")).toBeTruthy();
    expect(screen.getByText("25%")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
  });

  it("names the column by week over longer ranges", () => {
    overviewStore.getState().setTimeRange("30d");
    memoryQuery.current = { isPending: false, data: { buckets: [WEEK] } };

    render(<MemoryUsageView />);

    expect(screen.getByText("overview.memory.week")).toBeTruthy();
  });

  it("says when nothing is recorded", () => {
    memoryQuery.current = { isPending: false, data: { buckets: [] } };

    render(<MemoryUsageView />);

    expect(screen.getByText("overview.memory.noData")).toBeTruthy();
    expect(screen.queryByText("trend charts")).toBeNull();
  });
});
