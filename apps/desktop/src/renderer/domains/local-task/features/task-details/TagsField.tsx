import type { Task } from "@shared/contracts/generated/daemon";
import { useUpdateLocalTask } from "../../hooks/useLocalTaskMutations";
import { TagsEditor } from "../tags/TagsEditor";

type Props = { task: Task };

/** The tags of one Local Task; every change is saved. */
export function TagsField({ task }: Props) {
  const { mutateAsync: updateTask } = useUpdateLocalTask();

  return (
    <TagsEditor
      tagRefs={task.tagRefs}
      onTagIdsChange={(tagIds) => updateTask({ taskId: task.id, input: { tagIds } })}
    />
  );
}
