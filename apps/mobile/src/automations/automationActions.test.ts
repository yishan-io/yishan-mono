import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ call: vi.fn() }));

vi.mock("@/connection/connectionActions", () => ({ getDaemonClient: () => ({ call: mocked.call }) }));

const { RUN_NOW_HOLD_MS, runAutomationNow, setAutomationStatus } = await import("./automationActions");
const { startAutomationEventSync } = await import("./automationEventSync");
const { AutomationsUnavailableError } = await import("./errors");
const { automationListQueryOptions } = await import("./queries");
const { automationQueryKeys } = await import("./queryKeys");
const { queryClient } = await import("@/queryClient");

const runsKey = automationQueryKeys.runs("node", "a1");
const detailsKey = automationQueryKeys.details("node", "a1");
const forbidden = Object.assign(new Error("method not available remotely"), { code: -32007 });

beforeEach(() => {
  vi.useFakeTimers();
  mocked.call.mockReset();
  queryClient.clear();
});

afterEach(() => vi.useRealTimers());

describe("runAutomationNow", () => {
  it("sends one request for a double tap, also when the answer comes between the taps", async () => {
    mocked.call.mockResolvedValue({ ok: true, run: { id: "r1" } });
    const first = runAutomationNow("node", "a1");
    const second = runAutomationNow("node", "a1");
    await vi.advanceTimersByTimeAsync(RUN_NOW_HOLD_MS - 1);
    const third = runAutomationNow("node", "a1");
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([first, second, third]);
    expect(mocked.call).toHaveBeenCalledTimes(1);
    expect(mocked.call).toHaveBeenCalledWith("automation.runNow", { automationId: "a1" });

    const later = runAutomationNow("node", "a1");
    await vi.advanceTimersByTimeAsync(RUN_NOW_HOLD_MS);
    await later;
    expect(mocked.call).toHaveBeenCalledTimes(2);
  });

  it("shows the new run first, once", async () => {
    queryClient.setQueryData(runsKey, [{ id: "r0" }]);
    mocked.call.mockResolvedValue({ ok: true, run: { id: "r1" } });
    for (let tap = 0; tap < 2; tap += 1) {
      const run = runAutomationNow("node", "a1");
      await vi.advanceTimersByTimeAsync(RUN_NOW_HOLD_MS);
      await run;
    }
    expect(queryClient.getQueryData(runsKey)).toEqual([{ id: "r1" }, { id: "r0" }]);
  });

  it("reports a failure once and can be tried again at once", async () => {
    mocked.call.mockRejectedValueOnce(new Error("no runner"));
    const first = runAutomationNow("node", "a1");
    const second = runAutomationNow("node", "a1");
    await expect(first).rejects.toThrow("no runner");
    await expect(second).resolves.toBeUndefined();

    mocked.call.mockResolvedValue({ ok: true, run: { id: "r1" } });
    const retry = runAutomationNow("node", "a1");
    await vi.advanceTimersByTimeAsync(RUN_NOW_HOLD_MS);
    await retry;
    expect(mocked.call).toHaveBeenCalledTimes(2);
  });
});

describe("setAutomationStatus", () => {
  it("shows the state the computer answered", async () => {
    queryClient.setQueryData(detailsKey, { id: "a1", status: "active" });
    mocked.call.mockResolvedValue({ id: "a1", status: "paused" });
    await setAutomationStatus("node", "a1", "paused");
    expect(mocked.call).toHaveBeenCalledWith("automation.setStatus", { automationId: "a1", status: "paused" });
    expect(queryClient.getQueryData(detailsKey)).toEqual({ id: "a1", status: "paused" });
  });

  it("keeps the shown state on a failure and reads it again", async () => {
    queryClient.setQueryData(detailsKey, { id: "a1", status: "active" });
    mocked.call.mockRejectedValue(new Error("timed out"));
    await expect(setAutomationStatus("node", "a1", "paused")).rejects.toThrow("timed out");
    expect(queryClient.getQueryData(detailsKey)).toEqual({ id: "a1", status: "active" });
    expect(queryClient.getQueryState(detailsKey)?.isInvalidated).toBe(true);
  });
});

describe("automation queries", () => {
  it("says to update Yishan, without trying again, when an older daemon refuses the call", async () => {
    mocked.call.mockRejectedValue(forbidden);
    await expect(queryClient.fetchQuery(automationListQueryOptions("node", "p1"))).rejects.toBeInstanceOf(
      AutomationsUnavailableError,
    );
    const retry = automationListQueryOptions("node", "p1").retry as (count: number, error: unknown) => boolean;
    expect(retry(0, new AutomationsUnavailableError())).toBe(false);
    expect(retry(0, new Error("timed out"))).toBe(true);
  });
});

describe("startAutomationEventSync", () => {
  it("marks only that computer's automations outdated when one changes", () => {
    const client = new QueryClient();
    const otherKey = automationQueryKeys.runs("other", "a1");
    client.setQueryData(runsKey, []);
    client.setQueryData(otherKey, []);
    let emit = () => {};
    startAutomationEventSync(
      "node",
      ((topic: string, listener: () => void) => {
        if (topic === "automation.changed") emit = listener;
        return () => {};
      }) as Parameters<typeof startAutomationEventSync>[1],
      client,
    );
    emit();
    expect(client.getQueryState(runsKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(otherKey)?.isInvalidated).toBe(false);
  });
});
