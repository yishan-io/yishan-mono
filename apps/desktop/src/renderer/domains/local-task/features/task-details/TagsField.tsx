import type { Task } from "@shared/contracts/generated/daemon";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { updateLocalTask } from "../../mutations/taskMutations";
import { TagsEditor } from "../tags/TagsEditor";

type Props = { task: Task };

/** The tags of one Local Task; every change is saved. */
export function TagsField({ task }: Props) {
  const { mutateAsync: updateTask } = useLocalTaskMutation(updateLocalTask);

  return (
    <TagsEditor
      tagRefs={task.tagRefs}
      onTagIdsChange={(tagIds) => updateTask({ taskId: task.id, input: { tagIds } })}
    />
  );
}
