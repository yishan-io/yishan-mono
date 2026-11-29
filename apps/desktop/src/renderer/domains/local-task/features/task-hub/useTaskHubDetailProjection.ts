import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback } from "react";
import { createLocalTaskTag, updateLocalTask } from "../../commands/localTaskCommands";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTaskContext, useLocalTaskDetails } from "../../hooks/useLocalTaskDetail";
import type { LocalTask, LocalTaskPriority, LocalTaskStatus } from "../../localTaskTypes";
import { toLoadState } from "../../queries/localTaskQueries";
import { localTaskStore } from "../../state/localTaskStore";

/** Detail projection state and commands for a selected Task Hub task. */
export type TaskHubDetailProjection = ReturnType<typeof useTaskHubDetailProjection>;

/** Loads and mutates the selected Task Hub task's detail projection. */
export function useTaskHubDetailProjection(selectedTask: LocalTask | undefined) {
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const contextQuery = useLocalTaskContext(selectedTask?.id);
  const detailsQuery = useLocalTaskDetails(selectedTask?.id);
  const isMutationLoading = localTaskStore((state) => state.isMutationLoading);
  const mutationError = localTaskStore((state) => state.mutationError);

  const handleRetryContext = useCallback(() => void contextQuery.refetch(), [contextQuery.refetch]);
  const handleRetryDetails = useCallback(() => void detailsQuery.refetch(), [detailsQuery.refetch]);
  const handleDetailStatus = useCallback(
    (status: LocalTaskStatus) => {
      if (!selectedTask) return;
      // fire-and-forget: Local Task store owns loading and error state.
      void updateLocalTask(selectedTask.id, { status }).catch((statusError) =>
        console.error("Failed to update Local Task status", statusError),
      );
    },
    [selectedTask],
  );
  const handleDetailPriority = useCallback(
    (priority: LocalTaskPriority) => {
      if (!selectedTask) return;
      // fire-and-forget: Local Task store owns loading and error state.
      void updateLocalTask(selectedTask.id, { priority }).catch((priorityError) =>
        console.error("Failed to update Local Task priority", priorityError),
      );
    },
    [selectedTask],
  );
  const handleDetailTagIdsChange = useCallback(
    async (tagIds: string[]) => {
      if (selectedTask) await updateLocalTask(selectedTask.id, { tagIds });
    },
    [selectedTask],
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
