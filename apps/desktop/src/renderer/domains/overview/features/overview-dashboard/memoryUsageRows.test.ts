import type { OverviewMemoryWeek } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";
import { memoryUsageRows } from "./memoryUsageRows";

function week(overrides: Partial<OverviewMemoryWeek>): OverviewMemoryWeek {
  return {
    weekStartUtc: "2026-12-07T00:00:00Z",
    agent: "ys",
    renders: 0,
    sessions: 0,
    injectedTokens: 0,
    pinnedTokens: 0,
    userTokens: 0,
    projectTokens: 0,
    entriesShown: 0,
    entriesOmitted: 0,
    searches: 0,
    zeroHitSearches: 0,
    searchesThenRead: 0,
    reads: 0,
    saves: 0,
    failedCalls: 0,
    ...overrides,
  };
}

describe("memoryUsageRows", () => {
  it("averages per session start and per session, newest week first", () => {
    const rows = memoryUsageRows([
      week({ weekStartUtc: "2026-11-30T00:00:00Z", renders: 1, sessions: 1, injectedTokens: 100 }),
      week({ agent: "claude", renders: 4, sessions: 2, injectedTokens: 2000, userTokens: 800, entriesOmitted: 40 }),
      week({ renders: 2, sessions: 2, searches: 4, zeroHitSearches: 1, searchesThenRead: 2, reads: 2, saves: 2 }),
    ]);

    expect(rows.map((row) => row.id)).toEqual([
      "2026-12-07T00:00:00Z:claude",
      "2026-12-07T00:00:00Z:ys",
      "2026-11-30T00:00:00Z:ys",
    ]);
    expect(rows[0]).toMatchObject({ starts: 4, sessions: 2, injectedTokens: 500, userTokens: 200, entriesOmitted: 10 });
    expect(rows[1]).toMatchObject({ toolCallsPerSession: 4, zeroHitShare: 0.25, searchThenReadShare: 0.5, saves: 2 });
  });

  it("leaves out what it cannot divide, and extraction saves are not tool calls", () => {
    const [row] = memoryUsageRows([week({ agent: "extraction", sessions: 0, saves: 3 })]);

    expect(row).toMatchObject({ injectedTokens: null, toolCallsPerSession: null, zeroHitShare: null, saves: 3 });
  });
});
