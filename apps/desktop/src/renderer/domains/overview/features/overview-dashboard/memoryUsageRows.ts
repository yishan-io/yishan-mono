import type { OverviewMemoryWeek } from "@yishan-io/core/daemon/generated";

/** One row of the Memory table: a week's figures for one agent, per session where it makes sense. */
export type MemoryUsageRow = {
  id: string;
  weekStartUtc: string;
  agent: string;
  sessions: number;
  /** Session starts: a Claude resume, clear or compact starts again and injects again. */
  starts: number;
  /** Averages per session start; null without starts. */
  injectedTokens: number | null;
  userTokens: number | null;
  projectTokens: number | null;
  entriesOmitted: number | null;
  /** memory_search, memory_read and memory_save calls per session; null without sessions. */
  toolCallsPerSession: number | null;
  /** Shares of the searches, 0–1; null without searches. */
  zeroHitShare: number | null;
  searchThenReadShare: number | null;
  saves: number;
};

function ratio(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

/** The weeks newest first, each week's agents in the daemon's order. */
export function memoryUsageRows(weeks: ReadonlyArray<OverviewMemoryWeek>): MemoryUsageRow[] {
  const rows = weeks.map((week) => {
    const calls = week.searches + week.reads + (week.agent === "extraction" ? 0 : week.saves);
    return {
      id: `${week.weekStartUtc}:${week.agent}`,
      weekStartUtc: week.weekStartUtc,
      agent: week.agent,
      sessions: week.sessions,
      starts: week.renders,
      injectedTokens: ratio(week.injectedTokens, week.renders),
      userTokens: ratio(week.userTokens, week.renders),
      projectTokens: ratio(week.projectTokens, week.renders),
      entriesOmitted: ratio(week.entriesOmitted, week.renders),
      toolCallsPerSession: ratio(calls, week.sessions),
      zeroHitShare: ratio(week.zeroHitSearches, week.searches),
      searchThenReadShare: ratio(week.searchesThenRead, week.searches),
      saves: week.saves,
    };
  });
  return rows.sort((a, b) => b.weekStartUtc.localeCompare(a.weekStartUtc));
}
