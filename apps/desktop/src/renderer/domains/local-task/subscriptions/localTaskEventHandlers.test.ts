import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localTaskKeys } from "../queries/localTaskQueries";
import { startLocalTaskEventHandlers } from "./localTaskEventHandlers";

type Listener = (payload: object) => void;

const listeners = new Map<string, Listener>();
const unsubscribe = vi.fn();
const subscribe = ((topic: string, listener: Listener) => {
  listeners.set(topic, listener);
  return unsubscribe;
}) as unknown as Parameters<typeof startLocalTaskEventHandlers>[0];

const contextKey = (taskId: string) => localTaskKeys.context(getQueryScope(), taskId);
const isInvalidated = (taskId: string) => rendererQueryClient.getQueryState(contextKey(taskId))?.isInvalidated;

beforeEach(() => {
  for (const id of ["task-1", "task-2"]) rendererQueryClient.setQueryData(contextKey(id), { directory: "", files: [] });
});

afterEach(() => {
  rendererQueryClient.clear();
  listeners.clear();
  vi.clearAllMocks();
});

describe("startLocalTaskEventHandlers", () => {
  it("refetches every Local Task query when tasks change", () => {
    startLocalTaskEventHandlers(subscribe);
    listeners.get("localTask.changed")?.({});
    expect([isInvalidated("task-1"), isInvalidated("task-2")]).toEqual([true, true]);
  });

  it("listens to nothing but Local Task changes", () => {
    startLocalTaskEventHandlers(subscribe);
    expect([...listeners.keys()]).toEqual(["localTask.changed"]);
  });

  it("unsubscribes every binding on teardown", () => {
    startLocalTaskEventHandlers(subscribe)();
    expect(unsubscribe).toHaveBeenCalledTimes(listeners.size);
  });
});
