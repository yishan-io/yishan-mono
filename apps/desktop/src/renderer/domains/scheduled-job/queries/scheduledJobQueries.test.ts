import type { QueryScope } from "@renderer/domains/session";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("../daemon/scheduledJobDaemonClient", () => ({
  listScheduledJobs: vi.fn(),
  listScheduledJobRuns: vi.fn(),
}));

import type { ScheduledJobRecord, ScheduledJobRunRecord } from "../schedule/scheduledJobTypes";
import { prependRun, removeJob, scheduledJobQueries, upsertJob } from "./scheduledJobQueries";

const scope: QueryScope = { userId: "u1", daemonId: "d1", organizationId: "org-1" };
const job = (id: string, name = id) => ({ id, name }) as ScheduledJobRecord;
const run = (id: string, status: ScheduledJobRunRecord["status"] = "succeeded") =>
  ({ id, status }) as ScheduledJobRunRecord;

describe("scheduled job cache updates", () => {
  it("upserts by id and appends new jobs", () => {
    const jobs = [job("a"), job("b")];
    expect(upsertJob(jobs, job("b", "renamed")).map((item) => item.name)).toEqual(["a", "renamed"]);
    expect(upsertJob(jobs, job("c")).map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(upsertJob(undefined, job("a"))).toEqual([job("a")]);
  });

  it("removes a job by id", () => {
    expect(removeJob([job("a"), job("b")], "a")).toEqual([job("b")]);
    expect(removeJob(undefined, "a")).toBeUndefined();
  });

  it("prepends a new run once and keeps the display limit", () => {
    const runs = Array.from({ length: 20 }, (_, index) => run(`r${index}`));
    const next = prependRun(runs, run("new"));
    expect(next).toHaveLength(20);
    expect(next[0]?.id).toBe("new");
    expect(prependRun(next, run("new"))).toBe(next);
  });
});

describe("scheduledJobQueries", () => {
  it("does not load without an organization", () => {
    expect(scheduledJobQueries.list({ ...scope, organizationId: null }).enabled).toBe(false);
    expect(scheduledJobQueries.list(scope).enabled).toBe(true);
  });

  it("polls the runs list only while a run is in progress", () => {
    const client = new QueryClient();
    const options = scheduledJobQueries.runs(scope, "job-1");
    const interval = options.refetchInterval as (query: unknown) => number | false;
    const query = (data: ScheduledJobRunRecord[] | undefined) => ({ state: { data } });

    expect(interval(query([run("a", "running")]))).toBe(10_000);
    expect(interval(query([run("a", "pending")]))).toBe(10_000);
    expect(interval(query([run("a", "succeeded")]))).toBe(false);
    expect(interval(query(undefined))).toBe(false);
    client.clear();
  });
});
