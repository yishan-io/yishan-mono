import { daemonClient } from "@renderer/transport/daemon";
import type { Task } from "@shared/contracts/generated/daemon";
import type { CreateLocalTaskInput, UpdateLocalTaskInput } from "../localTaskTypes";

/** Maps the UI's stable tag IDs to the wire's `tagRefs`. */
function mapTagIDsToRefs<Input extends { tagIds?: string[] }>(
  input: Input,
): Omit<Input, "tagIds"> & { tagRefs?: { id: string }[] } {
  const { tagIds, ...legacyInput } = input;
  if (tagIds === undefined) return legacyInput;
  return { ...legacyInput, tagRefs: tagIds.map((id) => ({ id })) };
}

/** Creates one Local Task. */
export function createLocalTask(input: CreateLocalTaskInput): Promise<Task> {
  return daemonClient.call("localTask.create", mapTagIDsToRefs(input));
}

/** Updates mutable Local Task metadata. */
export function updateLocalTask(taskId: string, input: UpdateLocalTaskInput): Promise<Task> {
  return daemonClient.call("localTask.update", { id: taskId, ...mapTagIDsToRefs(input) });
}
