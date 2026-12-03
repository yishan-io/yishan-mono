import { useQueryScope } from "@renderer/domains/session";
import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { type TaskHubFilterIntent, setLocalTaskHubFilters } from "../mutations/hubFilterMutations";
import { localTaskKeys } from "../queries/localTaskQueries";

/** Runs one Local Task write, so every view sees one busy and error state (useLocalTaskMutationState). */
export function useLocalTaskMutation<Input, Result>(write: (input: Input) => Promise<Result>) {
  return useMutation({
    mutationKey: localTaskKeys.mutation(useQueryScope()),
    mutationFn: (input: Input) => write(input),
  });
}

/**
 * Applies a Task Hub filter intent. Writes of one scope run one at a time, so
 * each intent sees the result of the one before it; a failed save keeps the
 * previous filters and shows as the shared error.
 */
export function useSetLocalTaskHubFilters(): (intent: TaskHubFilterIntent) => Promise<void> {
  const scope = useQueryScope();
  const { mutateAsync } = useMutation({
    mutationKey: localTaskKeys.mutation(scope),
    scope: { id: JSON.stringify(localTaskKeys.hubFilters(scope)) },
    mutationFn: (intent: TaskHubFilterIntent) => setLocalTaskHubFilters(scope, intent),
  });
  return useCallback(
    (intent) => mutateAsync(intent).catch((error: unknown) => console.error("Failed to save Task Hub filters", error)),
    [mutateAsync],
  );
}
