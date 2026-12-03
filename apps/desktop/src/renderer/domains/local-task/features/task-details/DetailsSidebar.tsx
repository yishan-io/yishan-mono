import { Stack, Typography } from "@mui/material";
import { MetadataField } from "@renderer/ui/task/MetadataField";
import { TaskKey } from "@renderer/ui/task/TaskKey";
import { TaskPrioritySelect } from "@renderer/ui/task/TaskPrioritySelect";
import { TaskStatusSelect } from "@renderer/ui/task/TaskStatusSelect";
import type { Task } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import type { LocalTaskContextFileName } from "../../localTaskTypes";
import { updateLocalTask } from "../../mutations/taskMutations";
import { ContextFiles } from "./ContextFiles";
import { LocationFields } from "./LocationFields";
import { TagsField } from "./TagsField";
import type { TaskDetailsLayout } from "./TaskDetails";

type Props = {
  task: Task;
  layout: TaskDetailsLayout;
  onContextFileOpen?: (fileName: LocalTaskContextFileName) => void;
};

/** Editable Local Task metadata beside, or below, its description. */
export function DetailsSidebar({ task, layout, onContextFileOpen }: Props) {
  const { t, i18n } = useTranslation();
  const { mutate: updateTask } = useLocalTaskMutation(updateLocalTask);
  const { isMutationLoading } = useLocalTaskMutationState();
  const isSideBySide = layout === "side-by-side";
  const updatedAtDate = new Date(task.updatedAt);
  const updatedAt = Number.isNaN(updatedAtDate.getTime())
    ? t("localTask.states.unknownDate")
    : new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(updatedAtDate);

  return (
    <Stack
      data-testid="local-task-details-sidebar"
      spacing={3}
      sx={{ minWidth: 0, position: isSideBySide ? "sticky" : "static", top: 0, alignSelf: "start" }}
    >
      <MetadataField label={t("localTask.fields.key")}>
        <TaskKey task={task} />
      </MetadataField>
      {isSideBySide ? (
        <>
          <MetadataField label={t("localTask.fields.status")}>
            <TaskStatusSelect
              compact
              value={task.status}
              disabled={isMutationLoading}
              onChange={(status) => updateTask({ taskId: task.id, input: { status } })}
            />
          </MetadataField>
          <MetadataField label={t("localTask.fields.priority")}>
            <TaskPrioritySelect
              compact
              value={task.priority}
              disabled={isMutationLoading}
              onChange={(priority) => updateTask({ taskId: task.id, input: { priority } })}
            />
          </MetadataField>
          <MetadataField label={t("localTask.fields.tags")}>
            <TagsField task={task} />
          </MetadataField>
          <LocationFields task={task} />
        </>
      ) : null}
      <MetadataField label={t("localTask.fields.updatedAt")}>
        <Typography variant="body2">{updatedAt}</Typography>
      </MetadataField>
      <ContextFiles taskId={task.id} onOpen={onContextFileOpen} />
    </Stack>
  );
}
