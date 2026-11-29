import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import { localTaskKeys } from "../queries/localTaskQueries";

/**
 * Runs a Local Task write through the query client's mutation cache under the
 * shared local-task mutation key, so every view sees one busy and error state
 * (hooks/useLocalTaskMutationState). Writes that pass the same serialScope run
 * one at a time, in call order.
 */
export function runLocalTaskMutation<T>(operation: () => Promise<T>, serialScope?: string): Promise<T> {
  const mutation = rendererQueryClient.getMutationCache().build(rendererQueryClient, {
    mutationKey: localTaskKeys.mutation(getQueryScope()),
    mutationFn: operation,
    ...(serialScope ? { scope: { id: serialScope } } : {}),
  });
  return mutation.execute(undefined);
}
