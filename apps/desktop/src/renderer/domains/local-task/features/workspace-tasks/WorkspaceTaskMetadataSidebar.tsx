import { Stack, Typography } from "@mui/material";
import { MetadataField } from "@renderer/ui/task/MetadataField";
import { TaskKey } from "@renderer/ui/task/TaskKey";
import { TaskPrioritySelect } from "@renderer/ui/task/TaskPrioritySelect";
import { TaskStatusSelect } from "@renderer/ui/task/TaskStatusSelect";
import type { Task } from "@shared/contracts/generated/daemon";
import { useTranslation } from "react-i18next";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { useUpdateLocalTask } from "../../hooks/useLocalTaskMutations";
import type { LocalTaskContextFileName } from "../../localTaskTypes";
import { TaskContextFiles } from "./TaskContextFiles";
import { TaskTagsField } from "./TaskTagsField";
import type { TaskDetailsLayout } from "./WorkspaceTaskDetails";
import { WorkspaceTaskLocationMetadata } from "./WorkspaceTaskLocationMetadata";

type Props = {
  task: Task;
  layout: TaskDetailsLayout;
  onContextFileOpen?: (fileName: LocalTaskContextFileName) => void;
};

/** Editable Local Task metadata beside, or below, its description. */
export function WorkspaceTaskMetadataSidebar({ task, layout, onContextFileOpen }: Props) {
  const { t, i18n } = useTranslation();
  const { mutate: updateTask } = useUpdateLocalTask();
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
            <TaskTagsField task={task} />
          </MetadataField>
          <WorkspaceTaskLocationMetadata task={task} />
        </>
      ) : null}
      <MetadataField label={t("localTask.fields.updatedAt")}>
        <Typography variant="body2">{updatedAt}</Typography>
      </MetadataField>
      <TaskContextFiles taskId={task.id} onOpen={onContextFileOpen} />
    </Stack>
  );
}
