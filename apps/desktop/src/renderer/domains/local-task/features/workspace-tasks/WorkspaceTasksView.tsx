import { Alert, Box, Typography } from "@mui/material";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import { RowActionsMenu } from "@renderer/ui/common/RowActionsMenu";
import { TooltipIconButton } from "@renderer/ui/common/TooltipIconButton";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { WorkspaceLink } from "@yishan-io/core/daemon/generated";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuLink, LuPlus, LuRefreshCw } from "react-icons/lu";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { useWorkspaceLocalTasks } from "../../hooks/useWorkspaceLocalTasks";
import { localTaskStore } from "../../state/localTaskStore";
import { CreateTaskDialog } from "../task-create/CreateTaskDialog";
import { DetailPane } from "./DetailPane";
import { LinkTaskDialog } from "./LinkTaskDialog";
import { TaskLinks } from "./TaskLinks";

type Props = { workspaceId: string };

const NO_LINKS: WorkspaceLink[] = [];

/** Renders workspace task navigation and the dedicated details pane. */
export function WorkspaceTasksView({ workspaceId }: Props) {
  const { t } = useTranslation();
  const workspaceQuery = useWorkspaceLocalTasks(workspaceId);
  const links = workspaceQuery.data?.links ?? NO_LINKS;
  const taskById = useMemo(
    () => Object.fromEntries((workspaceQuery.data?.tasks ?? []).map((task) => [task.id, task])),
    [workspaceQuery.data?.tasks],
  );
  const storedSelectedTaskId = localTaskStore((state) => state.selectedWorkspaceTaskId);
  const { isMutationLoading, mutationError } = useLocalTaskMutationState();
  const linkedLinks = useMemo(() => links.filter((link) => link.unlinkedAt === null), [links]);
  // The row highlight falls back to the first daemon-ordered link.
  const selectedTaskId = links.some((link) => link.localTaskId === storedSelectedTaskId)
    ? storedSelectedTaskId
    : (links[0]?.localTaskId ?? null);
  const [isLinkOpen, setIsLinkOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [detailNavigation, setDetailNavigation] = useState<{ workspaceId: string; taskId: string } | null>(null);
  const detailTaskId = detailNavigation?.workspaceId === workspaceId ? detailNavigation.taskId : null;

  useEffect(() => {
    setDetailNavigation((currentNavigation) =>
      currentNavigation?.workspaceId === workspaceId ? currentNavigation : null,
    );
    setIsLinkOpen(false);
    setIsCreateOpen(false);
  }, [workspaceId]);

  useEffect(() => {
    if (detailTaskId && workspaceQuery.isSuccess && !linkedLinks.some((link) => link.localTaskId === detailTaskId)) {
      setDetailNavigation(null);
    }
  }, [detailTaskId, linkedLinks, workspaceQuery.isSuccess]);
  const handleRetry = useCallback(() => void workspaceQuery.refetch(), [workspaceQuery.refetch]);
  const handleCreateAction = useCallback(() => setIsCreateOpen(true), []);
  const handleOpenLink = useCallback(() => setIsLinkOpen(true), []);
  const handleSelectTask = useCallback(
    (taskId: string) => {
      localTaskStore.getState().selectWorkspaceTask(taskId);
      setDetailNavigation({ workspaceId, taskId });
    },
    [workspaceId],
  );
  const handleBack = useCallback(() => setDetailNavigation(null), []);

  if (workspaceQuery.isPending) {
    return (
      <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
        <CenteredSpinner label={t("localTask.states.loading")} />
      </Box>
    );
  }

  if (workspaceQuery.isError) {
    return (
      <Box sx={{ p: 2 }}>
        <ErrorRetryAlert message={getErrorMessage(workspaceQuery.error)} onRetry={handleRetry} />
      </Box>
    );
  }

  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        overflow: "hidden",
        px: 1,
        py: 0.5,
      }}
    >
      {mutationError ? (
        <Alert severity="error" sx={{ mb: 1 }}>
          {mutationError}
        </Alert>
      ) : null}
      {detailTaskId ? (
        <DetailPane taskId={detailTaskId} onBack={handleBack} />
      ) : (
        <>
          <Box sx={{ display: "flex", alignItems: "center", gap: ICON_BUTTON_GAP, pl: 0.75, color: "text.secondary" }}>
            <Typography sx={{ flex: 1, fontSize: 12, color: "text.secondary" }}>
              {t("localTask.workspace.title")}
            </Typography>
            <TooltipIconButton
              label={t("localTask.actions.refresh")}
              size="small"
              disabled={isMutationLoading}
              onClick={handleRetry}
            >
              <LuRefreshCw size={14} />
            </TooltipIconButton>
            <RowActionsMenu
              label={t("localTask.actions.workspaceMenu")}
              disabled={isMutationLoading}
              items={[
                {
                  key: "create",
                  label: t("localTask.actions.createLocal"),
                  icon: <LuPlus size={14} />,
                  onClick: handleCreateAction,
                },
                {
                  key: "link",
                  label: t("localTask.actions.link"),
                  icon: <LuLink size={14} />,
                  onClick: handleOpenLink,
                },
              ]}
            />
          </Box>
          {linkedLinks.length > 0 ? (
            <TaskLinks
              links={linkedLinks}
              taskById={taskById}
              selectedTaskId={selectedTaskId}
              onSelect={handleSelectTask}
            />
          ) : (
            <Typography color="textSecondary" sx={{ px: 0.75, pb: 1, fontSize: 12 }}>
              {t("localTask.workspace.noLinks")}
            </Typography>
          )}
          <LinkTaskDialog open={isLinkOpen} workspaceId={workspaceId} onClose={() => setIsLinkOpen(false)} />
          <CreateTaskDialog open={isCreateOpen} workspaceId={workspaceId} onClose={() => setIsCreateOpen(false)} />
        </>
      )}
    </Box>
  );
}
