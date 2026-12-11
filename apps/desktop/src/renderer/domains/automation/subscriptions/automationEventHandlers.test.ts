import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { automationKeys } from "../queries/automationQueries";
import { startAutomationEventHandlers } from "./automationEventHandlers";

type Change = { automationId: string; change: "created" | "updated" | "deleted" | "run" };

const listeners = new Map<string, (payload: Change) => void>();
const unsubscribe = vi.fn();
const subscribe = ((topic: string, listener: (payload: Change) => void) => {
  listeners.set(topic, listener);
  return unsubscribe;
}) as unknown as Parameters<typeof startAutomationEventHandlers>[0];

const listKey = () => automationKeys.list(getQueryScope());
const runsKey = (automationId: string) => automationKeys.runs(getQueryScope(), automationId);
const isInvalidated = (key: readonly unknown[]) => rendererQueryClient.getQueryState(key)?.isInvalidated;

function emit(change: Change) {
  listeners.get("automation.changed")?.(change);
}

beforeEach(() => {
  rendererQueryClient.setQueryData(listKey(), []);
  for (const id of ["a-1", "a-2"]) rendererQueryClient.setQueryData(runsKey(id), []);
  startAutomationEventHandlers(subscribe);
});

afterEach(() => {
  rendererQueryClient.clear();
  listeners.clear();
  vi.clearAllMocks();
});

describe("startAutomationEventHandlers", () => {
  it("refetches the list when an automation changes", () => {
    emit({ automationId: "a-1", change: "updated" });
    expect([isInvalidated(listKey()), isInvalidated(runsKey("a-1"))]).toEqual([true, false]);
  });

  it("refetches the automation's runs when one of its runs changes", () => {
    emit({ automationId: "a-1", change: "run" });
    expect([isInvalidated(listKey()), isInvalidated(runsKey("a-1")), isInvalidated(runsKey("a-2"))]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("drops a deleted automation's runs", () => {
    emit({ automationId: "a-1", change: "deleted" });
    expect(rendererQueryClient.getQueryState(runsKey("a-1"))).toBeUndefined();
  });

  it("stops listening on teardown", () => {
    const stop = startAutomationEventHandlers(subscribe);
    stop();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
