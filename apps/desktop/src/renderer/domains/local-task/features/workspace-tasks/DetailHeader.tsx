import { Box, Button, IconButton, Tooltip } from "@mui/material";
import { TaskPriorityIcon } from "@renderer/ui/task/TaskPriorityIcon";
import { TaskPriorityMenu } from "@renderer/ui/task/TaskPriorityMenu";
import { TaskStatusIcon } from "@renderer/ui/task/TaskStatusIcon";
import { TaskStatusMenu } from "@renderer/ui/task/TaskStatusMenu";
import type { Task } from "@shared/contracts/generated/daemon";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuArrowLeft } from "react-icons/lu";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { updateLocalTask } from "../../mutations/taskMutations";

const DETAIL_ACTION_BUTTON_SX = { fontSize: "0.75rem" };

type Props = {
  /** Absent until the task is loaded. */
  task?: Task;
  onBack: () => void;
};

/** Back navigation and compact status and priority controls of one Local Task. */
export function DetailHeader({ task, onBack }: Props) {
  const { t } = useTranslation();
  const { mutate: updateTask } = useLocalTaskMutation(updateLocalTask);
  const { isMutationLoading } = useLocalTaskMutationState();
  const [statusMenuAnchor, setStatusMenuAnchor] = useState<HTMLElement | null>(null);
  const [priorityMenuAnchor, setPriorityMenuAnchor] = useState<HTMLElement | null>(null);

  return (
    <Box sx={{ display: "flex", alignItems: "center", mb: 1.5 }}>
      <Tooltip title={t("common.actions.back")}>
        <IconButton size="small" aria-label={t("common.actions.back")} onClick={onBack}>
          <LuArrowLeft size={17} />
        </IconButton>
      </Tooltip>
      {task ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, ml: "auto" }}>
          <Tooltip title={t(`localTask.status.${task.status}`)}>
            <Button
              size="small"
              color="inherit"
              disabled={isMutationLoading}
              aria-label={t("localTask.fields.status")}
              sx={DETAIL_ACTION_BUTTON_SX}
              startIcon={<TaskStatusIcon status={task.status} />}
              onClick={(event) => setStatusMenuAnchor(event.currentTarget)}
            >
              {t(`localTask.status.${task.status}`)}
            </Button>
          </Tooltip>
          <Tooltip title={t(`localTask.priority.${task.priority}`)}>
            <Button
              size="small"
              color="inherit"
              disabled={isMutationLoading}
              aria-label={t("localTask.fields.priority")}
              sx={DETAIL_ACTION_BUTTON_SX}
              startIcon={<TaskPriorityIcon priority={task.priority} />}
              onClick={(event) => setPriorityMenuAnchor(event.currentTarget)}
            >
              {t(`localTask.priority.${task.priority}`)}
            </Button>
          </Tooltip>
          <TaskStatusMenu
            anchorEl={statusMenuAnchor}
            onSelect={(status) => updateTask({ taskId: task.id, input: { status } })}
            onClose={() => setStatusMenuAnchor(null)}
          />
          <TaskPriorityMenu
            anchorEl={priorityMenuAnchor}
            onSelect={(priority) => updateTask({ taskId: task.id, input: { priority } })}
            onClose={() => setPriorityMenuAnchor(null)}
          />
        </Box>
      ) : null}
    </Box>
  );
}
