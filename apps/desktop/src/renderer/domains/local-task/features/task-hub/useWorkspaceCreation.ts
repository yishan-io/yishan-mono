import { projectPath, supportsGitFeatures } from "@renderer/domains/workspace";
import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import type { Task } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createWorkspaceForLocalTask } from "../../commands/localTaskWorkspaceCommands";

type TaskHubWorkspaceCreation = {
  creatingTaskIds: ReadonlySet<string>;
  unavailableTaskIds: ReadonlySet<string>;
  handleCreateWorkspace: (task: Task) => Promise<void>;
};

/** Provides per-task creation state and availability for Task Hub workspace launches. */
export function useWorkspaceCreation(tasks: Task[], projects: ProjectWithWorkspaces[]): TaskHubWorkspaceCreation {
  const [creatingTaskIds, setCreatingTaskIds] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const activeTaskIds = new Set(tasks.filter((task) => task.hasActiveWorkspace).map((task) => task.id));
    setCreatingTaskIds((taskIds) => {
      const pendingTaskIds = new Set([...taskIds].filter((taskId) => !activeTaskIds.has(taskId)));
      return pendingTaskIds.size === taskIds.size ? taskIds : pendingTaskIds;
    });
  }, [tasks]);
  const handleCreateWorkspace = useCallback(async (task: Task) => {
    setCreatingTaskIds((taskIds) => new Set(taskIds).add(task.id));
    try {
      // Accepted: the task stays busy until it is listed with an active workspace.
      await createWorkspaceForLocalTask(task);
      return;
    } catch (error) {
      showToast({
        severity: "error",
        title: i18n.t("workspace.notice.createFailed"),
        message: getErrorMessage(error),
      });
    }
    setCreatingTaskIds((taskIds) => {
      const pendingTaskIds = new Set(taskIds);
      pendingTaskIds.delete(task.id);
      return pendingTaskIds;
    });
  }, []);
  const unavailableTaskIds = useMemo(() => {
    const projectsById = new Map(projects.map((project) => [project.id, project]));
    return new Set(
      tasks.flatMap((task) => {
        if (!task.projectId || !task.key) return task.projectId ? [task.id] : [];
        const project = projectsById.get(task.projectId);
        if (!project) return [task.id];
        const canStartWorkspace =
          supportsGitFeatures(project.sourceType) &&
          Boolean(project.repoKey?.trim() || project.id) &&
          Boolean(projectPath(project));
        return canStartWorkspace ? [] : [task.id];
      }),
    );
  }, [projects, tasks]);

  return { creatingTaskIds, unavailableTaskIds, handleCreateWorkspace };
}
