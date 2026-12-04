import { type QueryScope, getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import type {
  LocalTaskCreateParams,
  LocalTaskSetTemplatesParams,
  LocalTaskTemplatesResult,
  LocalTaskUpdateParams,
  Task,
  WorkspaceLink,
} from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import { localTaskKeys } from "../queries/localTaskQueries";

/** The result of creating a task and attempting to link it to a workspace. */
export type CreateAndLinkLocalTaskResult =
  | { status: "linked"; task: Task }
  | { status: "created"; task: Task; linkError: string };

/** Task fields with the UI's tag IDs instead of the wire's tagRefs. */
type CreateLocalTaskInput = Omit<LocalTaskCreateParams, "tagRefs"> & { tagIds?: string[] };
type UpdateLocalTaskInput = Omit<LocalTaskUpdateParams, "id" | "tagRefs"> & { tagIds?: string[] };

type TaskWorkspace = { taskId: string; workspaceId: string };

export async function createLocalTask(input: CreateLocalTaskInput): Promise<Task> {
  const scope = getQueryScope();
  const task = await createTask(scope, input);
  await invalidateAll(scope);
  return task;
}

/** Creates a task and links it to a workspace; a failed link keeps the created task. */
export async function createAndLinkLocalTask({
  input,
  workspaceId,
}: {
  input: CreateLocalTaskInput;
  workspaceId: string;
}): Promise<CreateAndLinkLocalTaskResult> {
  const scope = getQueryScope();
  const task = await createTask(scope, input);
  let linkError: string | undefined;
  try {
    await daemonClient.call("localTask.linkWorkspace", { taskId: task.id, workspaceId });
  } catch (error) {
    linkError = getErrorMessage(error);
  }
  await invalidateAll(scope);
  return linkError === undefined ? { status: "linked", task } : { status: "created", task, linkError };
}

export async function updateLocalTask({
  taskId,
  input,
}: { taskId: string; input: UpdateLocalTaskInput }): Promise<Task> {
  const scope = getQueryScope();
  const task = await daemonClient.call("localTask.update", { id: taskId, ...withTagRefs(input) });
  setTaskData(scope, task);
  await invalidateAll(scope);
  return task;
}

export async function linkLocalTaskWorkspace(target: TaskWorkspace): Promise<WorkspaceLink> {
  const scope = getQueryScope();
  const link = await daemonClient.call("localTask.linkWorkspace", target);
  await invalidateAll(scope);
  return link;
}

export async function unlinkLocalTaskWorkspace(linkId: string): Promise<void> {
  const scope = getQueryScope();
  await daemonClient.call("localTask.unlinkWorkspace", { linkId });
  await invalidateAll(scope);
}

/** Saves templates and stores the daemon's response as the cached template list. */
export async function saveLocalTaskTemplates(input: LocalTaskSetTemplatesParams): Promise<LocalTaskTemplatesResult> {
  const scope = getQueryScope();
  const saved = await daemonClient.call("localTask.setTemplates", input);
  rendererQueryClient.setQueryData(localTaskKeys.templates(scope), saved);
  return saved;
}

async function createTask(scope: QueryScope, input: CreateLocalTaskInput): Promise<Task> {
  const task = await daemonClient.call("localTask.create", withTagRefs({ ...input, id: input.id ?? generateId() }));
  setTaskData(scope, task);
  return task;
}

/** Maps the UI's stable tag IDs to the wire's `tagRefs`. */
function withTagRefs<Input extends { tagIds?: string[] }>(
  input: Input,
): Omit<Input, "tagIds"> & { tagRefs?: { id: string }[] } {
  const { tagIds, ...rest } = input;
  return tagIds === undefined ? rest : { ...rest, tagRefs: tagIds.map((id) => ({ id })) };
}

/** Shows a written task at once in its detail query; lists follow the invalidation. */
function setTaskData(scope: QueryScope, task: Task): void {
  rendererQueryClient.setQueryData(localTaskKeys.task(scope, task.id), task);
}

/** Marks every Local Task query of the scope stale; mounted ones refetch. A task write can add tags. */
async function invalidateAll(scope: QueryScope): Promise<void> {
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.all(scope) });
}
