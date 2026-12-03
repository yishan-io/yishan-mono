import { Box, ButtonBase, Card, IconButton, Menu, MenuItem, Tooltip, Typography } from "@mui/material";
import { ConfirmDialog } from "@renderer/ui/common/ConfirmDialog";
import { TaskKey } from "@renderer/ui/task/TaskKey";
import { TaskPriorityIcon } from "@renderer/ui/task/TaskPriorityIcon";
import { TaskStatusIcon } from "@renderer/ui/task/TaskStatusIcon";
import { TaskTags } from "@renderer/ui/task/TaskTags";
import type { Task, WorkspaceLink } from "@shared/contracts/generated/daemon";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsis } from "react-icons/lu";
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
  const [actionMenuAnchor, setActionMenuAnchor] = useState<HTMLElement | null>(null);
  const isUnlinked = link.unlinkedAt !== null;
  const displayedStatus = isUnlinked ? "unlinked" : (task?.status ?? link.status);
  const displayedStatusLabel = isUnlinked ? t("localTask.link.unlinked") : t(`localTask.status.${displayedStatus}`);
  const handleSelect = useCallback(() => onSelect(link.localTaskId), [link.localTaskId, onSelect]);
  const handleConfirmUnlink = useCallback(() => {
    unlink(link.id);
    setIsConfirmingUnlink(false);
  }, [link.id, unlink]);
  const handleRequestUnlink = useCallback(() => {
    setActionMenuAnchor(null);
    setIsConfirmingUnlink(true);
  }, []);
  const handleOpenActionMenu = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    setActionMenuAnchor(event.currentTarget);
  }, []);
  const handleCloseActionMenu = useCallback(() => setActionMenuAnchor(null), []);

  return (
    <Card
      variant="outlined"
      sx={{
        mb: 0.5,
        p: 1.25,
        overflow: "visible",
        bgcolor: "background.paper",
        transition: (theme) =>
          theme.transitions.create("background-color", { duration: theme.transitions.duration.shortest }),
        position: "relative",
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      <ButtonBase
        onClick={handleSelect}
        aria-pressed={selected}
        sx={{
          width: "100%",
          p: 0,
          pr: isUnlinked ? 0 : 3.5,
          display: "flex",
          flexDirection: "column",
          alignItems: "stretch",
          textAlign: "left",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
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
          <Typography variant="body2" sx={{ fontSize: "0.875rem" }} noWrap>
            {task?.title ?? link.localTaskId}
          </Typography>
        </Box>
        {task ? (
          <Box data-testid="workspace-task-card-tags" sx={{ mt: 1.5, minWidth: 0 }}>
            <TaskTags tagRefs={task.tagRefs} dense tagCatalog={tagCatalog} />
          </Box>
        ) : null}
      </ButtonBase>
      {!isUnlinked ? (
        <>
          <IconButton
            size="small"
            disabled={isMutationLoading}
            aria-label={t("localTask.actions.taskMenu")}
            onClick={handleOpenActionMenu}
            sx={{ position: "absolute", top: 6, right: 6 }}
          >
            <LuEllipsis size={16} />
          </IconButton>
          <Menu anchorEl={actionMenuAnchor} open={Boolean(actionMenuAnchor)} onClose={handleCloseActionMenu}>
            <MenuItem disabled={isMutationLoading} onClick={handleRequestUnlink} sx={{ color: "error.main" }}>
              {t("localTask.actions.unlink")}
            </MenuItem>
          </Menu>
        </>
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
    </Card>
  );
}
