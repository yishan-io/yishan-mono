import { Alert, Box, CircularProgress, Pagination, type PaginationProps, Typography } from "@mui/material";
import { PageHeader } from "@renderer/app/contracts/pageHeader";
import { useProjects } from "@renderer/domains/workspace";
import { useWorkspaces } from "@renderer/domains/workspace";
import { AddButton } from "@renderer/ui/common/AddButton";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import type { ProjectDisplay, Task } from "@shared/contracts/generated/daemon";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuListTodo } from "react-icons/lu";
import { useLocalTask } from "../../hooks/useLocalTaskDetail";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { useTaskHub } from "../../hooks/useTaskHub";
import { CreateTaskDialog } from "../task-create/CreateTaskDialog";
import { getFolderWorkspaceProjectOptions } from "../task-create/projectOptions";
import { TaskDetails } from "../task-details/TaskDetails";
import { SearchToolbar } from "./SearchToolbar";
import { TaskList } from "./TaskList";
import { usePagination } from "./usePagination";
import { useWorkspaceCreation } from "./useWorkspaceCreation";

type TaskHubProjectFilterOption = { id: string; name: string; icon?: string };
type TaskHubProjectDisplay = ProjectDisplay;
type TaskHubProjectDisplays = {
  projectDisplayById: Record<string, TaskHubProjectDisplay>;
  folderProjectIds: ReadonlySet<string>;
};

/** Resolves Task Hub displays for daemon projects and synthetic folder projects. */
export function resolveTaskHubProjectDisplays(
  projectDisplayById: Record<string, TaskHubProjectDisplay>,
  tasks: Task[],
  workspaces: WorkspaceRecord[],
): TaskHubProjectDisplays {
  const folderProjectIds = new Set<string>();
  const resolvedProjectDisplayById = { ...projectDisplayById };
  for (const task of tasks) {
    if (task.projectId && task.projectKind === "folder" && task.projectName) {
      folderProjectIds.add(task.projectId);
      resolvedProjectDisplayById[task.projectId] = {
        id: task.projectId,
        name: task.projectName,
        icon: "folder",
        color: "text.secondary",
      };
    }
  }

  for (const folderProject of getFolderWorkspaceProjectOptions(workspaces)) {
    folderProjectIds.add(folderProject.id);
    resolvedProjectDisplayById[folderProject.id] = folderProject;
  }
  return { projectDisplayById: resolvedProjectDisplayById, folderProjectIds };
}

/** Merges the renderer catalog with all daemon-resolved Hub project displays by stable project ID. */
export function getTaskHubProjectFilterOptions(
  projects: ProjectWithWorkspaces[],
  projectDisplayById: Record<string, TaskHubProjectFilterOption>,
): TaskHubProjectFilterOption[] {
  const projectsById = new Map(
    projects.map((project) => [
      project.id,
      project.icon
        ? { id: project.id, name: project.name, icon: project.icon }
        : { id: project.id, name: project.name },
    ]),
  );
  for (const project of Object.values(projectDisplayById)) {
    projectsById.set(
      project.id,
      project.icon
        ? { id: project.id, name: project.name, icon: project.icon }
        : { id: project.id, name: project.name },
    );
  }
  return [...projectsById.values()].sort((firstProject, secondProject) =>
    firstProject.name.localeCompare(secondProject.name),
  );
}

/** Renders the global Local Task Hub with creation, search, filters, and list states. */
export function TaskHubView() {
  const { t } = useTranslation();
  const hub = useTaskHub();
  const { tasks, filters, searchQuery, loadState, error, projectDisplayById } = hub;
  const projects = useProjects();
  const workspaces = useWorkspaces();
  const taskHubProjectDisplays = useMemo(
    () => resolveTaskHubProjectDisplays(projectDisplayById, tasks, workspaces),
    [projectDisplayById, tasks, workspaces],
  );
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const { paginatedTasks, pageCount, resolvedCurrentPage, setCurrentPage } = usePagination(tasks, filters, searchQuery);
  // The selected task stays open when a status change drops it from the filtered list.
  const selectedTask = useLocalTask(selectedTaskId).data;
  const { mutationError } = useLocalTaskMutationState();
  const filterProjects = useMemo(
    () => getTaskHubProjectFilterOptions(projects, taskHubProjectDisplays.projectDisplayById),
    [projects, taskHubProjectDisplays.projectDisplayById],
  );

  const { refetch: refetchHub } = hub;
  const handleRetry = useCallback(() => void refetchHub(), [refetchHub]);
  const handleOpenCreate = useCallback(() => setIsCreateOpen(true), []);
  const handleCloseCreate = useCallback(() => setIsCreateOpen(false), []);
  const handleSelectTask = useCallback((taskId: string) => setSelectedTaskId(taskId), []);
  const { creatingTaskIds, handleCreateWorkspace, unavailableTaskIds } = useWorkspaceCreation(tasks, projects);
  const handlePageChange = useCallback(
    (_event: React.ChangeEvent<unknown>, page: number) => setCurrentPage(page),
    [setCurrentPage],
  );
  const getPaginationItemAriaLabel = useCallback<NonNullable<PaginationProps["getItemAriaLabel"]>>(
    (type, page, selected) => {
      if (type === "previous") return t("localTask.pagination.previous");
      if (type === "next") return t("localTask.pagination.next");
      return t(selected ? "localTask.pagination.selectedPage" : "localTask.pagination.page", { page });
    },
    [t],
  );
  const handleBackToList = useCallback(() => setSelectedTaskId(null), []);

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", minWidth: 0 }}>
      <PageHeader
        data-testid="local-task-hub-title"
        icon={<LuListTodo size={16} />}
        title={selectedTask?.title ?? t("localTask.title")}
        onBack={selectedTask ? handleBackToList : undefined}
        actions={
          selectedTask ? undefined : <AddButton label={t("localTask.actions.create")} onClick={handleOpenCreate} />
        }
      />
      {selectedTask ? (
        <Box sx={{ flex: 1, minHeight: 0, overflow: "auto", p: 2 }}>
          {mutationError ? (
            <Alert severity="error" sx={{ mb: 1 }}>
              {mutationError}
            </Alert>
          ) : null}
          <TaskDetails task={selectedTask} layout="side-by-side" />
        </Box>
      ) : (
        <>
          <SearchToolbar filters={filters} projects={filterProjects} onRefresh={handleRetry} />
          {mutationError ? (
            <Alert severity="error" sx={{ mx: 2, mb: 1 }}>
              {mutationError}
            </Alert>
          ) : null}
          {loadState === "loading" ? (
            <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <CircularProgress aria-label={t("localTask.states.loading")} />
            </Box>
          ) : loadState === "error" ? (
            <Box sx={{ p: 3 }}>
              <ErrorRetryAlert message={error} onRetry={handleRetry} />
            </Box>
          ) : tasks.length === 0 ? (
            <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Typography color="textSecondary">{t("localTask.states.empty")}</Typography>
            </Box>
          ) : (
            <>
              <TaskList
                tasks={paginatedTasks}
                onSelect={handleSelectTask}
                projectDisplayById={taskHubProjectDisplays.projectDisplayById}
                folderProjectIds={taskHubProjectDisplays.folderProjectIds}
                unavailableTaskIds={unavailableTaskIds}
                creatingTaskIds={creatingTaskIds}
                onCreateWorkspace={handleCreateWorkspace}
              />
              {pageCount > 1 ? (
                <Box sx={{ display: "flex", justifyContent: "center", p: 1 }}>
                  <Pagination
                    count={pageCount}
                    page={resolvedCurrentPage}
                    aria-label={t("localTask.pagination.label")}
                    getItemAriaLabel={getPaginationItemAriaLabel}
                    onChange={handlePageChange}
                  />
                </Box>
              ) : null}
            </>
          )}
        </>
      )}
      <CreateTaskDialog open={isCreateOpen} onClose={handleCloseCreate} />
    </Box>
  );
}
