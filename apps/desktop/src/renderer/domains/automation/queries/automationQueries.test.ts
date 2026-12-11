import type { QueryScope } from "@renderer/domains/session";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({});
});

import type { Automation, AutomationRun as Run } from "@yishan-io/core/daemon/generated";
import { automationQueries, prependRun, removeAutomation, upsertAutomation } from "./automationQueries";

const scope: QueryScope = { daemonId: "d1" };
const job = (id: string, name = id) => ({ id, name }) as Automation;
const run = (id: string, status: Run["status"] = "succeeded") => ({ id, status }) as Run;

describe("automation cache updates", () => {
  it("upserts by id and appends new automations", () => {
    const jobs = [job("a"), job("b")];
    expect(upsertAutomation(jobs, job("b", "renamed")).map((item) => item.name)).toEqual(["a", "renamed"]);
    expect(upsertAutomation(jobs, job("c")).map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(upsertAutomation(undefined, job("a"))).toEqual([job("a")]);
  });

  it("removes an automation by id", () => {
    expect(removeAutomation([job("a"), job("b")], "a")).toEqual([job("b")]);
    expect(removeAutomation(undefined, "a")).toBeUndefined();
  });

  it("prepends a new run once and keeps the display limit", () => {
    const runs = Array.from({ length: 20 }, (_, index) => run(`r${index}`));
    const next = prependRun(runs, run("new"));
    expect(next).toHaveLength(20);
    expect(next[0]?.id).toBe("new");
    expect(prependRun(next, run("new"))).toBe(next);
  });
});

describe("automationQueries", () => {
  it("polls the runs list only while a run is in progress", () => {
    const client = new QueryClient();
    const options = automationQueries.runs(scope, "a-1");
    const interval = options.refetchInterval as (query: unknown) => number | false;
    const query = (data: Run[] | undefined) => ({ state: { data } });

    expect(interval(query([run("a", "running")]))).toBe(10_000);
    expect(interval(query([run("a", "pending")]))).toBe(10_000);
    expect(interval(query([run("a", "succeeded")]))).toBe(false);
    expect(interval(query(undefined))).toBe(false);
    client.clear();
  });
});
