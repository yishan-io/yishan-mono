import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from "@mui/material";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import type { WorkspaceLink } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsis, LuLink, LuPlus, LuRefreshCw } from "react-icons/lu";
import { navigateToLocalTaskProject, openLocalTaskContextFile } from "../../commands/localTaskCommands";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTask, useLocalTaskContext, useLocalTaskDetails } from "../../hooks/useLocalTaskDetail";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { useCreateLocalTaskTag, useUpdateLocalTask } from "../../hooks/useLocalTaskMutations";
import { useWorkspaceLocalTasks } from "../../hooks/useWorkspaceLocalTasks";
import type { LocalTaskContextFileName, LocalTaskPriority, LocalTaskStatus } from "../../localTaskTypes";
import { toLoadState } from "../../queries/localTaskQueries";
import { localTaskStore } from "../../state/localTaskStore";
import { CreateLocalTaskDialog } from "../task-hub/CreateLocalTaskDialog";
import { LinkLocalTaskDialog } from "./LinkLocalTaskDialog";
import { VirtualizedWorkspaceTaskLinks } from "./VirtualizedWorkspaceTaskLinks";
import { WorkspaceTaskDetailHeader } from "./WorkspaceTaskDetailHeader";
import { WorkspaceTaskDetails } from "./WorkspaceTaskDetails";

type WorkspaceTasksViewProps = { workspaceId: string };

const NO_LINKS: WorkspaceLink[] = [];

/** Renders workspace task navigation and the dedicated details pane. */
export function WorkspaceTasksView({ workspaceId }: WorkspaceTasksViewProps) {
  const { mutateAsync: updateLocalTask } = useUpdateLocalTask();
  const { mutateAsync: createLocalTaskTag } = useCreateLocalTaskTag();
  const { t } = useTranslation();
  const workspaceQuery = useWorkspaceLocalTasks(workspaceId);
  const links = workspaceQuery.data?.links ?? NO_LINKS;
  const taskById = useMemo(
    () => Object.fromEntries((workspaceQuery.data?.tasks ?? []).map((task) => [task.id, task])),
    [workspaceQuery.data?.tasks],
  );
  const storedSelectedTaskId = localTaskStore((state) => state.selectedWorkspaceTaskId);
  const { isMutationLoading, mutationError } = useLocalTaskMutationState();
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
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
  const taskQuery = useLocalTask(detailTaskId);
  const selectedTask = taskQuery.data;
  const contextQuery = useLocalTaskContext(selectedTask?.id);
  const detailsQuery = useLocalTaskDetails(selectedTask?.id);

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
  const handleDetailStatus = useCallback(
    (status: LocalTaskStatus) => {
      if (detailTaskId) {
        void updateLocalTask({ taskId: detailTaskId, input: { status } }).catch((statusError) =>
          console.error("Failed to update Local Task status", statusError),
        );
      }
    },
    [detailTaskId, updateLocalTask],
  );
  const handleDetailPriority = useCallback(
    (priority: LocalTaskPriority) => {
      if (detailTaskId) {
        void updateLocalTask({ taskId: detailTaskId, input: { priority } }).catch((priorityError) =>
          console.error("Failed to update Local Task priority", priorityError),
        );
      }
    },
    [detailTaskId, updateLocalTask],
  );
  const handleRetryDetails = useCallback(() => void detailsQuery.refetch(), [detailsQuery.refetch]);
  const handleRetryTask = useCallback(() => void taskQuery.refetch(), [taskQuery.refetch]);
  const handleContextFileOpen = useCallback(
    (fileName: LocalTaskContextFileName) => {
      if (detailTaskId) openLocalTaskContextFile(workspaceId, detailTaskId, fileName);
    },
    [detailTaskId, workspaceId],
  );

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
        <Alert severity="error" action={<Button onClick={handleRetry}>{t("localTask.actions.retry")}</Button>}>
          {getErrorMessage(workspaceQuery.error)}
        </Alert>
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
        <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <WorkspaceTaskDetailHeader
            task={selectedTask}
            isMutationLoading={isMutationLoading}
            onBack={handleBack}
            onStatusChange={handleDetailStatus}
            onPriorityChange={handleDetailPriority}
          />
          {selectedTask ? (
            <WorkspaceTaskDetails
              task={selectedTask}
              context={contextQuery.data}
              contextLoadState={toLoadState(contextQuery)}
              contextError={contextQuery.error ? getErrorMessage(contextQuery.error) : null}
              details={detailsQuery.data}
              detailsLoadState={toLoadState(detailsQuery)}
              detailsError={detailsQuery.error ? getErrorMessage(detailsQuery.error) : null}
              onRetryDetails={handleRetryDetails}
              showLocationMetadata={false}
              showStatusAndPriority={false}
              showTagsAboveDescription
              layout="stacked"
              isMutationLoading={isMutationLoading}
              onStatusChange={handleDetailStatus}
              onPriorityChange={handleDetailPriority}
              onTagIdsChange={(tagIds) => updateLocalTask({ taskId: selectedTask.id, input: { tagIds } })}
              onCreateTag={createLocalTaskTag}
              onProjectNavigate={navigateToLocalTaskProject}
              onWorkspaceNavigate={(workspaceId, projectId) =>
                workspaceSelectionStore.getState().activateWorkspace({ workspaceId, projectId })
              }
              onContextFileOpen={handleContextFileOpen}
              tagCatalog={tagCatalog}
            />
          ) : taskQuery.isError ? (
            <Alert severity="error" action={<Button onClick={handleRetryTask}>{t("localTask.actions.retry")}</Button>}>
              {getErrorMessage(taskQuery.error)}
            </Alert>
          ) : (
            <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
              <CircularProgress size={24} aria-label={t("localTask.states.loading")} />
            </Box>
          )}
        </Box>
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
              isMutationLoading={isMutationLoading}
              onSelect={handleSelectTask}
              tagCatalog={tagCatalog}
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
