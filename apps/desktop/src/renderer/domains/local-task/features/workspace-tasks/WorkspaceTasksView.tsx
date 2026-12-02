import {
  Alert,
  Box,
  CircularProgress,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import type { WorkspaceLink } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsis, LuLink, LuPlus, LuRefreshCw } from "react-icons/lu";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { useWorkspaceLocalTasks } from "../../hooks/useWorkspaceLocalTasks";
import { localTaskStore } from "../../state/localTaskStore";
import { CreateLocalTaskDialog } from "../task-hub/CreateLocalTaskDialog";
import { LinkLocalTaskDialog } from "./LinkLocalTaskDialog";
import { VirtualizedWorkspaceTaskLinks } from "./VirtualizedWorkspaceTaskLinks";
import { WorkspaceTaskDetailPane } from "./WorkspaceTaskDetailPane";

type WorkspaceTasksViewProps = { workspaceId: string };

const NO_LINKS: WorkspaceLink[] = [];

/** Renders workspace task navigation and the dedicated details pane. */
export function WorkspaceTasksView({ workspaceId }: WorkspaceTasksViewProps) {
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
  const [actionMenuAnchor, setActionMenuAnchor] = useState<HTMLElement | null>(null);
  const [detailNavigation, setDetailNavigation] = useState<{ workspaceId: string; taskId: string } | null>(null);
  const detailTaskId = detailNavigation?.workspaceId === workspaceId ? detailNavigation.taskId : null;

  useEffect(() => {
    setDetailNavigation((currentNavigation) =>
      currentNavigation?.workspaceId === workspaceId ? currentNavigation : null,
    );
    setActionMenuAnchor(null);
    setIsLinkOpen(false);
    setIsCreateOpen(false);
  }, [workspaceId]);

  useEffect(() => {
    if (detailTaskId && workspaceQuery.isSuccess && !linkedLinks.some((link) => link.localTaskId === detailTaskId)) {
      setDetailNavigation(null);
    }
  }, [detailTaskId, linkedLinks, workspaceQuery.isSuccess]);
  const handleRetry = useCallback(() => void workspaceQuery.refetch(), [workspaceQuery.refetch]);
  const handleCloseActionMenu = useCallback(() => setActionMenuAnchor(null), []);
  const handleOpenActionMenu = useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    setActionMenuAnchor(event.currentTarget);
  }, []);
  const handleCreateAction = useCallback(() => {
    handleCloseActionMenu();
    setIsCreateOpen(true);
  }, [handleCloseActionMenu]);
  const handleOpenLink = useCallback(() => {
    handleCloseActionMenu();
    setIsLinkOpen(true);
  }, [handleCloseActionMenu]);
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
      <Box sx={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <CircularProgress aria-label={t("localTask.states.loading")} />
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
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden", p: 1.5 }}>
      {mutationError ? (
        <Alert severity="error" sx={{ mb: 1 }}>
          {mutationError}
        </Alert>
      ) : null}
      {detailTaskId ? (
        <WorkspaceTaskDetailPane taskId={detailTaskId} workspaceId={workspaceId} onBack={handleBack} />
      ) : (
        <>
          <Box sx={{ display: "flex", alignItems: "center", mb: 1 }}>
            <Typography variant="subtitle2" sx={{ flex: 1, fontWeight: 700 }}>
              {t("localTask.workspace.title")}
            </Typography>
            <Tooltip title={t("localTask.actions.refresh")}>
              <Box component="span">
                <IconButton
                  size="small"
                  disabled={isMutationLoading}
                  aria-label={t("localTask.actions.refresh")}
                  onClick={handleRetry}
                >
                  <LuRefreshCw size={16} />
                </IconButton>
              </Box>
            </Tooltip>
            <Tooltip title={t("localTask.actions.workspaceMenu")}>
              <Box component="span">
                <IconButton
                  size="small"
                  disabled={isMutationLoading}
                  aria-label={t("localTask.actions.workspaceMenu")}
                  onClick={handleOpenActionMenu}
                >
                  <LuEllipsis size={16} />
                </IconButton>
              </Box>
            </Tooltip>
            <Menu anchorEl={actionMenuAnchor} open={Boolean(actionMenuAnchor)} onClose={handleCloseActionMenu}>
              <MenuItem disabled={isMutationLoading} onClick={handleCreateAction}>
                <ListItemIcon>
                  <LuPlus size={15} />
                </ListItemIcon>
                <ListItemText>{t("localTask.actions.createLocal")}</ListItemText>
              </MenuItem>
              <MenuItem disabled={isMutationLoading} onClick={handleOpenLink}>
                <ListItemIcon>
                  <LuLink size={15} />
                </ListItemIcon>
                <ListItemText>{t("localTask.actions.link")}</ListItemText>
              </MenuItem>
            </Menu>
          </Box>
          {linkedLinks.length > 0 ? (
            <VirtualizedWorkspaceTaskLinks
              links={linkedLinks}
              taskById={taskById}
              selectedTaskId={selectedTaskId}
              onSelect={handleSelectTask}
            />
          ) : (
            <Typography color="text.secondary" sx={{ py: 2 }}>
              {t("localTask.workspace.noLinks")}
            </Typography>
          )}
          <LinkLocalTaskDialog open={isLinkOpen} workspaceId={workspaceId} onClose={() => setIsLinkOpen(false)} />
          <CreateLocalTaskDialog open={isCreateOpen} workspaceId={workspaceId} onClose={() => setIsCreateOpen(false)} />
        </>
      )}
    </Box>
  );
}
