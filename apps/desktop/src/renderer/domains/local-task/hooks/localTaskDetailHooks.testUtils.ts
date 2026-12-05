import type { ContextDetails, Details, Task } from "@shared/contracts/generated/daemon";
import { act } from "@testing-library/react";
import { vi } from "vitest";
import { create } from "zustand";
import type { LocalTaskLoadState } from "../queries/localTaskQueries";

/**
 * Test double for hooks/useLocalTaskDetail. Register it with
 *   vi.mock("<path>/hooks/useLocalTaskDetail", async () =>
 *     (await import("<path>/hooks/localTaskDetailHooks.testUtils")).mockLocalTaskDetailHooks);
 * Seed per-task data and load states the way tests used to seed the store;
 * useLocalTask returns tasks seeded with setMockTaskById, which stand for
 * tasks some cached list holds (the real hook's initialData).
 */
/** Applies a seed inside act so a mounted view re-renders before the next assertion. */
const inAct = (update: () => void): void => {
  act(update);
};

type Entry<T> = { data?: T; loadState?: LocalTaskLoadState; error?: string | null };

/** Seeded tasks, shared with the other Local Task hook doubles. */
export const mockTaskById = create<Record<string, Task>>()(() => ({}));

/** Makes list-seeded tasks findable, as the real hook finds tasks in cached lists. */
export const addMockListTasks = (tasks: Task[]): void =>
  mockTaskById.setState(Object.fromEntries(tasks.map((task) => [task.id, task])));
export const setMockTaskById = (tasks: Record<string, Task>) => inAct(() => mockTaskById.setState(tasks, true));

const mockState = create<{
  details: Record<string, Entry<Details>>;
  context: Record<string, Entry<ContextDetails>>;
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

export const setMockTaskDetailsMap = (values: Record<string, Details>) => inAct(() => merge("details", values, "data"));
export const setMockTaskDetailsLoadStateMap = (values: Record<string, LocalTaskLoadState>) =>
  inAct(() => merge("details", values, "loadState"));
export const setMockTaskDetailsErrorMap = (values: Record<string, string | null>) =>
  inAct(() => merge("details", values, "error"));
export const setMockTaskContextMap = (values: Record<string, ContextDetails>) =>
  inAct(() => merge("context", values, "data"));
export const setMockTaskContextLoadStateMap = (values: Record<string, LocalTaskLoadState>) =>
  inAct(() => merge("context", values, "loadState"));
export const setMockTaskContextErrorMap = (values: Record<string, string | null>) =>
  inAct(() => merge("context", values, "error"));

export function resetMockLocalTaskDetails(): void {
  mockState.setState({ details: {}, context: {} });
  mockTaskById.setState({}, true);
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
    const task = mockTaskById((tasks) => (taskId ? tasks[taskId] : undefined));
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
  /** Every document reads as "<document> of <task id>". */
  useLocalTaskDocument: (taskId: string, document: string) =>
    toQuery({ data: { id: taskId, document, content: `${document} of ${taskId}` } }, () => {}),
};
