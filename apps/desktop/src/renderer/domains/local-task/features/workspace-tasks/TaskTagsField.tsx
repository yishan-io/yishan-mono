import type { Task } from "@shared/contracts/generated/daemon";
import { useUpdateLocalTask } from "../../hooks/useLocalTaskMutations";
import { LocalTaskTagsInlineEditor } from "../tags/LocalTaskTagsInlineEditor";

type Props = { task: Task };

/** The tags of one Local Task; every change is saved. */
export function TaskTagsField({ task }: Props) {
  const { mutateAsync: updateTask } = useUpdateLocalTask();

  return (
    <LocalTaskTagsInlineEditor
      tagRefs={task.tagRefs}
      onTagIdsChange={(tagIds) => updateTask({ taskId: task.id, input: { tagIds } })}
    />
  );
}
