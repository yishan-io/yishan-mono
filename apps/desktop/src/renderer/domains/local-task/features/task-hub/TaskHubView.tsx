import { Alert, Box } from "@mui/material";
import { PageHeader } from "@renderer/app/contracts/pageHeader";
import { isGitProject, useProjects } from "@renderer/domains/workspace";
import { AddButton } from "@renderer/ui/common/AddButton";
import { CenteredSpinner } from "@renderer/ui/common/CenteredSpinner";
import { EmptyState } from "@renderer/ui/common/EmptyState";
import { ErrorRetryAlert } from "@renderer/ui/common/ErrorRetryAlert";
import type { ProjectWithWorkspaces } from "@yishan-io/core/daemon/generated";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuListTodo } from "react-icons/lu";
import { useLocalTaskTagCatalog } from "../../hooks/useLocalTaskCatalogs";
import { useLocalTask } from "../../hooks/useLocalTaskDetail";
import { useLocalTaskMutationState } from "../../hooks/useLocalTaskMutationState";
import { useTaskHub } from "../../hooks/useTaskHub";
import { CreateTaskDialog } from "../task-create/CreateTaskDialog";
import { TaskDetails } from "../task-details/TaskDetails";
import { FilterChips } from "./FilterChips";
import { SearchToolbar } from "./SearchToolbar";
import { TaskList } from "./TaskList";
import { useWorkspaceCreation } from "./useWorkspaceCreation";

/** The task list and a task's page share one width, as the overview's figures do. */
const TASK_PAGE_MAX_WIDTH = 1080;

type TaskHubProjectFilterOption = { id: string; name: string; icon?: string };

/**
 * Merges the renderer catalog with all daemon-resolved Hub project displays by stable project ID.
 * Hidden projects are left out, as in the navigator, unless one is the selected filter.
 */
export function getTaskHubProjectFilterOptions(
  projects: ProjectWithWorkspaces[],
  projectDisplayById: Record<string, TaskHubProjectFilterOption>,
  selectedProjectId?: string | null,
): TaskHubProjectFilterOption[] {
  const hiddenProjectIds = new Set(
    projects.filter((project) => project.hidden && project.id !== selectedProjectId).map((project) => project.id),
  );
  const projectsById = new Map<string, TaskHubProjectFilterOption>();
  for (const project of [...projects, ...Object.values(projectDisplayById)]) {
    if (hiddenProjectIds.has(project.id)) continue;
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
  const { catalog: tagCatalog } = useLocalTaskTagCatalog();
  const projects = useProjects();
  // A folder project has one workspace, so a task there cannot get a workspace of its own.
  const folderProjectIds = useMemo(
    () => new Set(projects.filter((project) => !isGitProject(project)).map((project) => project.id)),
    [projects],
  );
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  // The selected task stays open when a status change drops it from the filtered list.
  const selectedTask = useLocalTask(selectedTaskId).data;
  const { mutationError } = useLocalTaskMutationState();
  const filterProjects = useMemo(
    () => getTaskHubProjectFilterOptions(projects, projectDisplayById, filters.projectId),
    [projects, projectDisplayById, filters.projectId],
  );

  const { refetch: refetchHub } = hub;
  const handleRetry = useCallback(() => void refetchHub(), [refetchHub]);
  const handleOpenCreate = useCallback(() => setIsCreateOpen(true), []);
  const handleCloseCreate = useCallback(() => setIsCreateOpen(false), []);
  const handleSelectTask = useCallback((taskId: string) => setSelectedTaskId(taskId), []);
  const { creatingTaskIds, handleCreateWorkspace, unavailableTaskIds } = useWorkspaceCreation(tasks, projects);
  const handleBackToList = useCallback(() => setSelectedTaskId(null), []);

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", minWidth: 0 }}>
      <PageHeader
        data-testid="local-task-hub-title"
        icon={<LuListTodo size={16} />}
        // A task's own title is the large heading on its page: the header keeps the list's name.
        title={t("localTask.title")}
        onBack={selectedTask ? handleBackToList : undefined}
        actions={
          selectedTask ? undefined : (
            <>
              <SearchToolbar filters={filters} projects={filterProjects} />
              <AddButton label={t("localTask.actions.create")} onClick={handleOpenCreate} />
            </>
          )
        }
      />
      {selectedTask ? (
        <Box sx={{ flex: 1, minHeight: 0, overflow: "auto", px: 2, pb: 2 }}>
          {mutationError ? (
            <Alert severity="error" sx={{ mb: 1 }}>
              {mutationError}
            </Alert>
          ) : null}
          <TaskDetails task={selectedTask} layout="side-by-side" />
        </Box>
      ) : (
        // One column as wide as the task page's: the list does not stretch across a wide window.
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            width: "100%",
            maxWidth: TASK_PAGE_MAX_WIDTH,
            mx: "auto",
            px: 2,
            pt: 1,
            display: "flex",
            flexDirection: "column",
            gap: 1,
          }}
        >
          <FilterChips filters={filters} projects={filterProjects} tagCatalog={tagCatalog} />
          {mutationError ? <Alert severity="error">{mutationError}</Alert> : null}
          {loadState === "loading" ? (
            <CenteredSpinner label={t("localTask.states.loading")} />
          ) : loadState === "error" ? (
            <Box sx={{ p: 1 }}>
              <ErrorRetryAlert message={error} onRetry={handleRetry} />
            </Box>
          ) : tasks.length === 0 ? (
            <EmptyState icon={<LuListTodo size={24} />} title={t("localTask.states.empty")} />
          ) : (
            <TaskList
              // The daemon filters and searches: a new query is a new list, so its folds and Done page start over.
              key={JSON.stringify([filters, searchQuery])}
              tasks={tasks}
              onSelect={handleSelectTask}
              projectDisplayById={projectDisplayById}
              folderProjectIds={folderProjectIds}
              unavailableTaskIds={unavailableTaskIds}
              creatingTaskIds={creatingTaskIds}
              onCreateWorkspace={handleCreateWorkspace}
            />
          )}
        </Box>
      )}
      <CreateTaskDialog open={isCreateOpen} onClose={handleCloseCreate} />
    </Box>
  );
}
