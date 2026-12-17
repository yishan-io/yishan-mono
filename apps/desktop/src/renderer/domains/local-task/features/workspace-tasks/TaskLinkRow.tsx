import { Box, ButtonBase, Tooltip, Typography } from "@mui/material";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { RowActionsMenu } from "@renderer/ui/common/RowActionsMenu";
import { TaskKey } from "@renderer/ui/task/TaskKey";
import { TaskPriorityIcon } from "@renderer/ui/task/TaskPriorityIcon";
import { TaskStatusIcon } from "@renderer/ui/task/TaskStatusIcon";
import { TaskTags } from "@renderer/ui/task/TaskTags";
import type { Task, WorkspaceLink } from "@yishan-io/core/daemon/generated";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTaskMutation } from "../../hooks/useLocalTaskMutation";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { unlinkLocalTaskWorkspace } from "../../mutations/taskMutations";

type Props = {
  link: WorkspaceLink;
  task?: Task;
  selected: boolean;
  onSelect: (taskId: string) => void;
};

/** Renders one selectable current or historical workspace-task relationship and its supported actions. */
export function TaskLinkRow({ link, task, selected, onSelect }: Props) {
  const { mutate: unlink } = useLocalTaskMutation(unlinkLocalTaskWorkspace);
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const { isMutationLoading } = useLocalTaskMutationState();
  const { t } = useTranslation();
  const [isConfirmingUnlink, setIsConfirmingUnlink] = useState(false);
  const isUnlinked = link.unlinkedAt !== null;
  const displayedStatus = isUnlinked ? "unlinked" : (task?.status ?? link.status);
  const displayedStatusLabel = isUnlinked ? t("localTask.link.unlinked") : t(`localTask.status.${displayedStatus}`);
  const handleSelect = useCallback(() => onSelect(link.localTaskId), [link.localTaskId, onSelect]);
  const handleConfirmUnlink = useCallback(() => {
    unlink(link.id);
    setIsConfirmingUnlink(false);
  }, [link.id, unlink]);

  return (
    <Box
      sx={{
        position: "relative",
        display: "flex",
        alignItems: "flex-start",
        borderRadius: 1,
        bgcolor: selected ? "action.selected" : undefined,
        "&:hover": { bgcolor: selected ? "action.selected" : "action.hover" },
        "& .task-row-actions": { opacity: 0 },
        "&:hover .task-row-actions, &:focus-within .task-row-actions": { opacity: 1 },
      }}
    >
      <ButtonBase
        onClick={handleSelect}
        aria-pressed={selected}
        sx={{
          flex: 1,
          minWidth: 0,
          px: 0.75,
          py: 0.5,
          display: "flex",
          flexDirection: "column",
          alignItems: "stretch",
          textAlign: "left",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0, minHeight: 20 }}>
          {task ? (
            <Tooltip title={t(`localTask.priority.${task.priority}`)}>
              <TaskPriorityIcon
                priority={task.priority}
                aria-label={`${t("localTask.fields.priority")}: ${t(`localTask.priority.${task.priority}`)}`}
              />
            </Tooltip>
          ) : null}
          <TaskStatusIcon status={displayedStatus} label={displayedStatusLabel} />
          {task ? <TaskKey task={task} /> : null}
          <Typography variant="body2" sx={{ fontSize: 13 }} noWrap>
            {task?.title ?? link.localTaskId}
          </Typography>
        </Box>
        {task?.tagRefs?.length ? (
          <Box data-testid="workspace-task-card-tags" sx={{ mt: 0.5, minWidth: 0 }}>
            <TaskTags tagRefs={task.tagRefs} dense tagCatalog={tagCatalog} />
          </Box>
        ) : null}
      </ButtonBase>
      {!isUnlinked ? (
        <Box className="task-row-actions" sx={{ flexShrink: 0, mt: 0.25, mr: 0.25 }}>
          <RowActionsMenu
            label={t("localTask.actions.taskMenu")}
            disabled={isMutationLoading}
            items={[
              {
                key: "unlink",
                label: t("localTask.actions.unlink"),
                destructive: true,
                onClick: () => setIsConfirmingUnlink(true),
              },
            ]}
          />
        </Box>
      ) : null}
      <ConfirmDialog
        open={isConfirmingUnlink}
        title={t("localTask.unlink.title")}
        description={t("localTask.unlink.description", { title: task?.title ?? link.localTaskId })}
        confirmLabel={t("localTask.actions.unlink")}
        confirmColor="error"
        busy={isMutationLoading}
        onCancel={() => setIsConfirmingUnlink(false)}
        onConfirm={handleConfirmUnlink}
      />
    </Box>
  );
}
