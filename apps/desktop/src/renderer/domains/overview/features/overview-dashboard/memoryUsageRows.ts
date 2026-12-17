import type { OverviewMemoryBucket } from "@yishan-io/core/daemon/generated";

/** One row of the Memory table: a day's or week's figures for one agent, per session where it makes sense. */
export type MemoryUsageRow = {
  id: string;
  bucketStartUtc: string;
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

/** One bucket's figures for one agent. Extraction saves are not tool calls. */
export function memoryUsageRow(bucket: OverviewMemoryBucket): MemoryUsageRow {
  const calls = bucket.searches + bucket.reads + (bucket.agent === "extraction" ? 0 : bucket.saves);
  return {
    id: `${bucket.bucketStartUtc}:${bucket.agent}`,
    bucketStartUtc: bucket.bucketStartUtc,
    agent: bucket.agent,
    sessions: bucket.sessions,
    starts: bucket.renders,
    injectedTokens: ratio(bucket.injectedTokens, bucket.renders),
    userTokens: ratio(bucket.userTokens, bucket.renders),
    projectTokens: ratio(bucket.projectTokens, bucket.renders),
    entriesOmitted: ratio(bucket.entriesOmitted, bucket.renders),
    toolCallsPerSession: ratio(calls, bucket.sessions),
    zeroHitShare: ratio(bucket.zeroHitSearches, bucket.searches),
    searchThenReadShare: ratio(bucket.searchesThenRead, bucket.searches),
    saves: bucket.saves,
  };
}

/** The buckets newest first, each bucket's agents in the daemon's order. */
export function memoryUsageRows(buckets: ReadonlyArray<OverviewMemoryBucket>): MemoryUsageRow[] {
  return buckets.map(memoryUsageRow).sort((a, b) => b.bucketStartUtc.localeCompare(a.bucketStartUtc));
}

/** The agents the trend charts draw a line for; extraction neither starts sessions nor calls tools. */
export const MEMORY_TREND_AGENTS = ["ys", "claude"] as const;

export type MemoryTrendAgent = (typeof MEMORY_TREND_AGENTS)[number];

/** One point of the trend charts: a bucket's averages per agent; null where the agent has no data. */
export type MemoryTrendPoint = {
  date: string;
  injected: Record<MemoryTrendAgent, number | null>;
  calls: Record<MemoryTrendAgent, number | null>;
};

/** A point for every bucket key, oldest first, so a quiet day or week is a gap in the line, not a missing slot. */
export function memoryTrendPoints(
  buckets: ReadonlyArray<OverviewMemoryBucket>,
  dateKeys: ReadonlyArray<string>,
): MemoryTrendPoint[] {
  const rows = new Map(buckets.map((bucket) => [`${bucket.bucketStartUtc.slice(0, 10)}:${bucket.agent}`, bucket]));
  return dateKeys.map((date) => {
    const point: MemoryTrendPoint = { date, injected: { ys: null, claude: null }, calls: { ys: null, claude: null } };
    for (const agent of MEMORY_TREND_AGENTS) {
      const bucket = rows.get(`${date}:${agent}`);
      if (!bucket) continue;
      const row = memoryUsageRow(bucket);
      point.injected[agent] = row.injectedTokens;
      point.calls[agent] = row.toolCallsPerSession;
    }
    return point;
  });
}
