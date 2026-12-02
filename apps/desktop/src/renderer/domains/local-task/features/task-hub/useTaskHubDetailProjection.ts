import type { Task } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback } from "react";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTaskContext, useLocalTaskDetails } from "../../hooks/useLocalTaskDetail";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { useCreateLocalTaskTag, useUpdateLocalTask } from "../../hooks/useLocalTaskMutations";
import type { LocalTaskPriority, LocalTaskStatus } from "../../localTaskTypes";
import { toLoadState } from "../../queries/localTaskQueries";

/** Detail projection state and commands for a selected Task Hub task. */
export type TaskHubDetailProjection = ReturnType<typeof useTaskHubDetailProjection>;

/** Loads and mutates the selected Task Hub task's detail projection. */
export function useTaskHubDetailProjection(selectedTask: Task | undefined) {
  const { mutateAsync: updateLocalTask } = useUpdateLocalTask();
  const { mutateAsync: createLocalTaskTag } = useCreateLocalTaskTag();
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const contextQuery = useLocalTaskContext(selectedTask?.id);
  const detailsQuery = useLocalTaskDetails(selectedTask?.id);
  const { isMutationLoading, mutationError } = useLocalTaskMutationState();

  const handleRetryContext = useCallback(() => void contextQuery.refetch(), [contextQuery.refetch]);
  const handleRetryDetails = useCallback(() => void detailsQuery.refetch(), [detailsQuery.refetch]);
  const handleDetailStatus = useCallback(
    (status: LocalTaskStatus) => {
      if (!selectedTask) return;
      // fire-and-forget: Local Task store owns loading and error state.
      void updateLocalTask({ taskId: selectedTask.id, input: { status } }).catch((statusError) =>
        console.error("Failed to update Local Task status", statusError),
      );
    },
    [selectedTask, updateLocalTask],
  );
  const handleDetailPriority = useCallback(
    (priority: LocalTaskPriority) => {
      if (!selectedTask) return;
      // fire-and-forget: Local Task store owns loading and error state.
      void updateLocalTask({ taskId: selectedTask.id, input: { priority } }).catch((priorityError) =>
        console.error("Failed to update Local Task priority", priorityError),
      );
    },
    [selectedTask, updateLocalTask],
  );
  const handleDetailTagIdsChange = useCallback(
    async (tagIds: string[]) => {
      if (selectedTask) await updateLocalTask({ taskId: selectedTask.id, input: { tagIds } });
    },
    [selectedTask, updateLocalTask],
  );

  return {
    context: contextQuery.data,
    contextLoadState: toLoadState(contextQuery),
    contextError: contextQuery.error ? getErrorMessage(contextQuery.error) : null,
    details: detailsQuery.data,
    detailsLoadState: toLoadState(detailsQuery),
    detailsError: detailsQuery.error ? getErrorMessage(detailsQuery.error) : null,
    tagCatalog,
    isMutationLoading,
    mutationError,
    handleRetryContext,
    handleRetryDetails,
    handleDetailStatus,
    handleDetailPriority,
    handleDetailTagIdsChange,
    createLocalTaskTag,
  };
}
