import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scheduledJobKeys } from "../queries/scheduledJobQueries";
import { startScheduledJobEventHandlers } from "./scheduledJobEventHandlers";

type Change = { jobId: string; change: "created" | "updated" | "deleted" | "run" };

const listeners = new Map<string, (payload: Change) => void>();
const unsubscribe = vi.fn();
const subscribe = ((topic: string, listener: (payload: Change) => void) => {
  listeners.set(topic, listener);
  return unsubscribe;
}) as unknown as Parameters<typeof startScheduledJobEventHandlers>[0];

const listKey = () => scheduledJobKeys.list(getQueryScope());
const runsKey = (jobId: string) => scheduledJobKeys.runs(getQueryScope(), jobId);
const isInvalidated = (key: readonly unknown[]) => rendererQueryClient.getQueryState(key)?.isInvalidated;

function emit(change: Change) {
  listeners.get("scheduledJob.changed")?.(change);
}

beforeEach(() => {
  rendererQueryClient.setQueryData(listKey(), []);
  for (const id of ["job-1", "job-2"]) rendererQueryClient.setQueryData(runsKey(id), []);
  startScheduledJobEventHandlers(subscribe);
});

afterEach(() => {
  rendererQueryClient.clear();
  listeners.clear();
  vi.clearAllMocks();
});

describe("startScheduledJobEventHandlers", () => {
  it("refetches the job list when a job changes", () => {
    emit({ jobId: "job-1", change: "updated" });
    expect([isInvalidated(listKey()), isInvalidated(runsKey("job-1"))]).toEqual([true, false]);
  });

  it("refetches the job's runs when one of its runs changes", () => {
    emit({ jobId: "job-1", change: "run" });
    expect([isInvalidated(listKey()), isInvalidated(runsKey("job-1")), isInvalidated(runsKey("job-2"))]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("drops a deleted job's runs", () => {
    emit({ jobId: "job-1", change: "deleted" });
    expect(rendererQueryClient.getQueryState(runsKey("job-1"))).toBeUndefined();
  });

  it("stops listening on teardown", () => {
    const stop = startScheduledJobEventHandlers(subscribe);
    stop();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
