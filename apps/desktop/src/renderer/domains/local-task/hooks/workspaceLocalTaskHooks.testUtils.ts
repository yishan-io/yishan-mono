import { vi } from "vitest";
import { create } from "zustand";
import type { LocalTask, LocalTaskLoadState, LocalTaskWorkspaceLink } from "../localTaskTypes";
import { localTaskStore } from "../state/localTaskStore";

/**
 * Test double for hooks/useWorkspaceLocalTasks. Register it with
 *   vi.mock("<path>/hooks/useWorkspaceLocalTasks", async () =>
 *     (await import("<path>/hooks/workspaceLocalTaskHooks.testUtils")).mockWorkspaceLocalTaskHooks);
 * The workspace list holds the seeded tasks plus every task in
 * localTaskStore.taskById, as the old store-backed list did.
 */
type MockState = {
  links: LocalTaskWorkspaceLink[];
  tasks: LocalTask[];
  loadState: LocalTaskLoadState;
  error: string | null;
  candidates: LocalTask[];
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

export const setMockWorkspaceLinks = (links: LocalTaskWorkspaceLink[]) => mockState.setState({ links });
export const setMockWorkspaceTasks = (tasks: LocalTask[]) => mockState.setState({ tasks });
export const setMockWorkspaceLoadState = (loadState: LocalTaskLoadState) => mockState.setState({ loadState });
export const setMockWorkspaceError = (error: string | null) => mockState.setState({ error });
export const setMockLinkCandidateTasks = (candidates: LocalTask[]) => mockState.setState({ candidates });
export const setMockLinkCandidateLoadState = (candidateLoadState: LocalTaskLoadState) =>
  mockState.setState({ candidateLoadState });
export const setMockLinkCandidateError = (candidateError: string | null) => mockState.setState({ candidateError });

export function resetMockWorkspaceLocalTasks(): void {
  mockState.setState(initialMockState, true);
  refetchWorkspaceTasksMock.mockReset();
  refetchLinkCandidatesMock.mockReset();
}

function toQuery<T>(data: T, loadState: LocalTaskLoadState, error: string | null, refetch: () => unknown) {
  const isError = loadState === "error";
  const isLoading = loadState === "idle" || loadState === "loading";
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
    const storedTasks = localTaskStore((store) => store.taskById);
    const tasks = [...state.tasks, ...Object.values(storedTasks).filter((task) => !state.tasks.includes(task))];
    return toQuery({ tasks, links: state.links }, state.loadState, state.error, () =>
      refetchWorkspaceTasksMock(workspaceId),
    );
  },
  useLocalTaskLinkCandidates: (workspaceId: string, _open: boolean) => {
    const state = mockState();
    return toQuery(state.candidates, state.candidateLoadState, state.candidateError, () =>
      refetchLinkCandidatesMock(workspaceId),
    );
  },
};
