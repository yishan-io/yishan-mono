import { type QueryScope, getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { MutationOptions } from "@tanstack/react-query";
import type { CreateLocalTaskInput, LocalTaskStatus, UpdateLocalTaskInput } from "../localTaskTypes";
import { type TaskHubFilterIntent, localTaskMutations } from "./useLocalTaskMutations";

/**
 * Runs one Local Task write through the renderer mutation cache, the way a
 * mounted useMutation would: the shared busy/error state and the serial
 * scope apply.
 */
export function runLocalTaskWrite<TData, TVariables>(
  options: (scope: QueryScope) => MutationOptions<TData, Error, TVariables>,
  variables: TVariables,
): Promise<TData> {
  return rendererQueryClient.getMutationCache().build(rendererQueryClient, options(getQueryScope())).execute(variables);
}

/** The Local Task writes with positional arguments, for tests outside React. */
export const localTaskWrites = {
  createLocalTask: (input: CreateLocalTaskInput) => runLocalTaskWrite(localTaskMutations.create, input),
  updateLocalTask: (taskId: string, input: UpdateLocalTaskInput) =>
    runLocalTaskWrite(localTaskMutations.update, { taskId, input }),
  updateLocalTaskStatus: (taskId: string, status: LocalTaskStatus) =>
    runLocalTaskWrite(localTaskMutations.updateStatus, { taskId, status }),
  linkLocalTaskWorkspace: (taskId: string, workspaceId: string) =>
    runLocalTaskWrite(localTaskMutations.linkWorkspace, { taskId, workspaceId }),
  unlinkLocalTaskWorkspace: (linkId: string) => runLocalTaskWrite(localTaskMutations.unlinkWorkspace, linkId),
  createLocalTaskTag: (name: string) => runLocalTaskWrite(localTaskMutations.createTag, name),
  renameLocalTaskTag: (id: string, name: string) => runLocalTaskWrite(localTaskMutations.renameTag, { id, name }),
  deleteLocalTaskTag: (id: string) => runLocalTaskWrite(localTaskMutations.deleteTag, id),
  updateLocalTaskTagColor: (id: string, color: string | null) =>
    runLocalTaskWrite(localTaskMutations.updateTagColor, { id, color }),
  setLocalTaskHubFilters: (intent: TaskHubFilterIntent) =>
    runLocalTaskWrite(localTaskMutations.setHubFilters, intent).catch((error: unknown) =>
      console.error("Failed to save Task Hub filters", error),
    ),
};
