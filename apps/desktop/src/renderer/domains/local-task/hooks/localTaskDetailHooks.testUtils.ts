import { vi } from "vitest";
import { create } from "zustand";
import type { LocalTaskContextDetails, LocalTaskDetails, LocalTaskLoadState } from "../localTaskTypes";
import { localTaskStore } from "../state/localTaskStore";

/**
 * Test double for hooks/useLocalTaskDetail. Register it with
 *   vi.mock("<path>/hooks/useLocalTaskDetail", async () =>
 *     (await import("<path>/hooks/localTaskDetailHooks.testUtils")).mockLocalTaskDetailHooks);
 * Seed per-task data and load states the way tests used to seed the store;
 * useLocalTask reads localTaskStore.taskById, like the real hook's initialData.
 */
type Entry<T> = { data?: T; loadState?: LocalTaskLoadState; error?: string | null };

const mockState = create<{
  details: Record<string, Entry<LocalTaskDetails>>;
  context: Record<string, Entry<LocalTaskContextDetails>>;
}>()(() => ({ details: {}, context: {} }));

export const refetchTaskMock = vi.fn();
/** Records every task id a view asked useLocalTask for. */
export const requestedTaskIdsMock = vi.fn();
export const refetchDetailsMock = vi.fn();
export const refetchContextMock = vi.fn();

function merge<T>(
  kind: "details" | "context",
  values: Record<string, unknown>,
  field: "data" | "loadState" | "error",
): void {
  mockState.setState((state) => {
    const entries = { ...state[kind] } as Record<string, Entry<T>>;
    for (const [taskId, value] of Object.entries(values)) entries[taskId] = { ...entries[taskId], [field]: value };
    return { [kind]: entries };
  });
}

export const setMockTaskDetailsMap = (values: Record<string, LocalTaskDetails>) => merge("details", values, "data");
export const setMockTaskDetailsLoadStateMap = (values: Record<string, LocalTaskLoadState>) =>
  merge("details", values, "loadState");
export const setMockTaskDetailsErrorMap = (values: Record<string, string | null>) => merge("details", values, "error");
export const setMockTaskContextMap = (values: Record<string, LocalTaskContextDetails>) =>
  merge("context", values, "data");
export const setMockTaskContextLoadStateMap = (values: Record<string, LocalTaskLoadState>) =>
  merge("context", values, "loadState");
export const setMockTaskContextErrorMap = (values: Record<string, string | null>) => merge("context", values, "error");

export function resetMockLocalTaskDetails(): void {
  mockState.setState({ details: {}, context: {} });
  refetchTaskMock.mockReset();
  requestedTaskIdsMock.mockReset();
  refetchDetailsMock.mockReset();
  refetchContextMock.mockReset();
}

function toQuery<T>(entry: Entry<T> | undefined, refetch: () => unknown) {
  const loadState = entry?.loadState ?? (entry?.data !== undefined ? "loaded" : "idle");
  const status = loadState === "loaded" ? "success" : loadState === "error" ? "error" : "pending";
  return {
    data: entry?.data,
    status,
    fetchStatus: loadState === "loading" ? "fetching" : "idle",
    error: loadState === "error" ? new Error(entry?.error ?? "error") : null,
    isError: loadState === "error",
    isPending: status === "pending",
    refetch,
  } as const;
}

export const mockLocalTaskDetailHooks = {
  useLocalTask: (taskId: string | null | undefined) => {
    if (taskId) requestedTaskIdsMock(taskId);
    const task = localTaskStore((state) => (taskId ? state.taskById[taskId] : undefined));
    return toQuery(task ? { data: task } : undefined, () => refetchTaskMock(taskId));
  },
  useLocalTaskDetails: (taskId: string | null | undefined) => {
    const entry = mockState((state) => (taskId ? state.details[taskId] : undefined));
    return toQuery(entry, () => refetchDetailsMock(taskId));
  },
  useLocalTaskContext: (taskId: string | null | undefined) => {
    const entry = mockState((state) => (taskId ? state.context[taskId] : undefined));
    return toQuery(entry, () => refetchContextMock(taskId));
  },
};
