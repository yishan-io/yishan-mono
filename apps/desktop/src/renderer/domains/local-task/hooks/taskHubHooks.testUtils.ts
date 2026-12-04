import type { LocalTaskListParams, ProjectDisplay, Task } from "@shared/contracts/generated/daemon";
import { act } from "@testing-library/react";
import { vi } from "vitest";
import { create } from "zustand";
import type { LocalTaskLoadState } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";
import { addMockListTasks } from "./localTaskDetailHooks.testUtils";

/**
 * Test doubles for hooks/useTaskHub and hooks/useLocalTaskMutationState.
 * Register them with
 *   vi.mock("<path>/hooks/useTaskHub", async () =>
 *     (await import("<path>/hooks/taskHubHooks.testUtils")).mockTaskHubHooks);
 *   vi.mock("<path>/hooks/useLocalTaskMutationState", async () =>
 *     (await import("<path>/hooks/taskHubHooks.testUtils")).mockLocalTaskMutationStateHooks);
 * Search text stays in the real localTaskStore.
 */
/** Applies a seed inside act so a mounted view re-renders before the next assertion. */
const inAct = (update: () => void): void => {
  act(update);
};

type MockState = {
  tasks: Task[];
  projectDisplayById: Record<string, ProjectDisplay>;
  filters: LocalTaskListParams;
  loadState: LocalTaskLoadState;
  error: string | null;
  isMutationLoading: boolean;
  mutationError: string | null;
};

const initialMockState: MockState = {
  tasks: [],
  projectDisplayById: {},
  filters: {},
  loadState: "loaded",
  error: null,
  isMutationLoading: false,
  mutationError: null,
};

const mockState = create<MockState>()(() => initialMockState);

export const refetchHubMock = vi.fn();

export const setMockHubTasks = (tasks: Task[]) =>
  inAct(() => {
    mockState.setState({ tasks });
    addMockListTasks(tasks);
  });
export const setMockHubProjectDisplayById = (projectDisplayById: Record<string, ProjectDisplay>) =>
  inAct(() => mockState.setState({ projectDisplayById }));
export const getMockHubFilters = () => mockState.getState().filters;
export const setMockHubFilters = (filters: LocalTaskListParams) => inAct(() => mockState.setState({ filters }));
export const setMockHubLoadState = (loadState: LocalTaskLoadState) => inAct(() => mockState.setState({ loadState }));
export const setMockHubError = (error: string | null) => inAct(() => mockState.setState({ error }));
export const setMockMutationLoading = (isMutationLoading: boolean) =>
  inAct(() => mockState.setState({ isMutationLoading }));
export const setMockMutationError = (mutationError: string | null) =>
  inAct(() => mockState.setState({ mutationError }));

export function resetMockTaskHub(): void {
  mockState.setState(initialMockState, true);
  refetchHubMock.mockReset();
}

export const mockTaskHubHooks = {
  useTaskHub: () => {
    const state = mockState();
    const searchQuery = localTaskStore((store) => store.hubSearchQuery);
    return {
      filters: state.filters,
      searchQuery,
      tasks: state.tasks,
      projectDisplayById: state.projectDisplayById,
      loadState: state.loadState === "idle" ? "loading" : state.loadState,
      error: state.error,
      refetch: refetchHubMock,
    };
  },
};

export const mockLocalTaskMutationStateHooks = {
  useLocalTaskMutationState: () => {
    const state = mockState();
    return { isMutationLoading: state.isMutationLoading, mutationError: state.mutationError };
  },
};
