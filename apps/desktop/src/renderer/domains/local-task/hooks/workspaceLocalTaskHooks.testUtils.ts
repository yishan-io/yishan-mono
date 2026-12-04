import type { Task, WorkspaceLink } from "@shared/contracts/generated/daemon";
import { act } from "@testing-library/react";
import { vi } from "vitest";
import { create } from "zustand";
import type { LocalTaskLoadState } from "../queries/localTaskQueries";
import { addMockListTasks, mockTaskById } from "./localTaskDetailHooks.testUtils";

/**
 * Test double for hooks/useWorkspaceLocalTasks. Register it with
 *   vi.mock("<path>/hooks/useWorkspaceLocalTasks", async () =>
 *     (await import("<path>/hooks/workspaceLocalTaskHooks.testUtils")).mockWorkspaceLocalTaskHooks);
 * The workspace list holds the seeded tasks plus every task seeded with
 * setMockTaskById.
 */
/** Applies a seed inside act so a mounted view re-renders before the next assertion. */
const inAct = (update: () => void): void => {
  act(update);
};

type MockState = {
  links: WorkspaceLink[];
  tasks: Task[];
  loadState: LocalTaskLoadState;
  error: string | null;
  candidates: Task[];
  candidateLoadState: LocalTaskLoadState;
  candidateError: string | null;
};

const initialMockState: MockState = {
  links: [],
  tasks: [],
  loadState: "loaded",
  error: null,
  candidates: [],
  candidateLoadState: "loaded",
  candidateError: null,
};

const mockState = create<MockState>()(() => initialMockState);

export const refetchWorkspaceTasksMock = vi.fn();
export const refetchLinkCandidatesMock = vi.fn();

export const setMockWorkspaceLinks = (links: WorkspaceLink[]) => inAct(() => mockState.setState({ links }));
export const setMockWorkspaceTasks = (tasks: Task[]) =>
  inAct(() => {
    mockState.setState({ tasks });
    addMockListTasks(tasks);
  });
export const setMockWorkspaceLoadState = (loadState: LocalTaskLoadState) =>
  inAct(() => mockState.setState({ loadState }));
export const setMockWorkspaceError = (error: string | null) => inAct(() => mockState.setState({ error }));
export const setMockLinkCandidateTasks = (candidates: Task[]) => inAct(() => mockState.setState({ candidates }));
export const setMockLinkCandidateLoadState = (candidateLoadState: LocalTaskLoadState) =>
  inAct(() => mockState.setState({ candidateLoadState }));
export const setMockLinkCandidateError = (candidateError: string | null) =>
  inAct(() => mockState.setState({ candidateError }));

export function resetMockWorkspaceLocalTasks(): void {
  mockState.setState(initialMockState, true);
  refetchWorkspaceTasksMock.mockReset();
  refetchLinkCandidatesMock.mockReset();
}

/**
 * "loading" with seeded data is a background refetch (data stays); without
 * data, and "idle", it is the first load.
 */
function toQuery<T>(
  data: T,
  loadState: LocalTaskLoadState,
  error: string | null,
  refetch: () => unknown,
  hasData: boolean,
) {
  const isError = loadState === "error";
  const isLoading = loadState === "idle" || (loadState === "loading" && !hasData);
  return {
    data: isLoading && !isError ? undefined : data,
    error: isError ? new Error(error ?? "error") : null,
    isError,
    isPending: isLoading,
    isFetching: loadState === "loading",
    isSuccess: loadState === "loaded",
    refetch,
  } as const;
}

export const mockWorkspaceLocalTaskHooks = {
  useWorkspaceLocalTasks: (workspaceId: string) => {
    const state = mockState();
    const storedTasks = mockTaskById();
    const tasks = [...state.tasks, ...Object.values(storedTasks).filter((task) => !state.tasks.includes(task))];
    return toQuery(
      { tasks, links: state.links },
      state.loadState,
      state.error,
      () => refetchWorkspaceTasksMock(workspaceId),
      state.links.length > 0 || state.tasks.length > 0,
    );
  },
  useLocalTaskLinkCandidates: (workspaceId: string, _open: boolean) => {
    const state = mockState();
    return toQuery(
      state.candidates,
      state.candidateLoadState,
      state.candidateError,
      () => refetchLinkCandidatesMock(workspaceId),
      state.candidates.length > 0,
    );
  },
};
