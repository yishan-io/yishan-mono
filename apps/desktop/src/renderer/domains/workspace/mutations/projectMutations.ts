import { trackQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import type { ProjectCreateParams, ProjectCreateResult, ProjectUpdateParams } from "@yishan-io/core/daemon/generated";
import { getProjects, getVisibleProjectIds } from "../queries/projectLookups";
import { refreshProjects, updateCachedProjects } from "../queries/workspaceCache";

/**
 * Creates one project; a local path without git makes a folder project.
 * Returns nothing when the session changed meanwhile: the result is not shown then.
 */
export async function createProject(input: ProjectCreateParams): Promise<ProjectCreateResult | undefined> {
  const scope = trackQueryScope();
  try {
    const created = await daemonClient.call("project.create", input);
    if (!scope.isCurrent()) return undefined;

    const { project } = created;
    if (project) {
      updateCachedProjects((draft) => {
        draft.push(project);
      });
    }
    return created;
  } finally {
    scope.dispose();
  }
}

/** Saves project config on the daemon, which also moves a changed path and updates the context links. */
export async function updateProjectConfig(
  projectId: string,
  config: Omit<ProjectUpdateParams, "projectId" | "hidden">,
): Promise<void> {
  const scope = trackQueryScope();
  try {
    const updated = await daemonClient.call("project.update", { projectId, ...config });
    if (!scope.isCurrent()) return;

    updateCachedProjects((draft) => {
      const index = draft.findIndex((project) => project.id === projectId);
      if (index >= 0) draft[index] = updated;
    });
  } finally {
    scope.dispose();
  }
}

/** Deletes one project with its workspaces. The workspace list sync moves the selection off it. */
export async function deleteProject(projectId: string): Promise<void> {
  if (!projectId.trim()) throw new Error("A project ID is required to delete a project");
  const scope = trackQueryScope();
  try {
    await daemonClient.call("project.delete", { projectId });
    if (!scope.isCurrent()) return;
    updateCachedProjects((draft) => {
      const index = draft.findIndex((candidate) => candidate.id === projectId);
      if (index >= 0) draft.splice(index, 1);
    });
  } finally {
    scope.dispose();
  }
}

/** Moves draggedId to just before or after targetId; unknown IDs leave the list unchanged. */
function moveId(ids: string[], draggedId: string, targetId: string, position: "before" | "after"): string[] {
  if (draggedId === targetId || !ids.includes(draggedId) || !ids.includes(targetId)) return ids;
  const remaining = ids.filter((id) => id !== draggedId);
  const targetIndex = remaining.indexOf(targetId);
  remaining.splice(position === "after" ? targetIndex + 1 : targetIndex, 0, draggedId);
  return remaining;
}

function applyProjectOrder(projectIds: string[]): void {
  const rank = new Map(projectIds.map((id, index) => [id, index]));
  updateCachedProjects((draft) => {
    draft.sort((a, b) => (rank.get(a.id) ?? Number.POSITIVE_INFINITY) - (rank.get(b.id) ?? Number.POSITIVE_INFINITY));
  });
}

/**
 * Moves a project before or after another one. The navigator updates at once;
 * the whole order, hidden projects included, is then stored on
 * the daemon, and a failed write restores the previous order.
 */
export async function moveProject(draggedId: string, targetId: string, position: "before" | "after"): Promise<void> {
  const previousIds = getProjects().map((project) => project.id);
  const nextIds = moveId(previousIds, draggedId, targetId, position);
  if (nextIds === previousIds) return;

  applyProjectOrder(nextIds);
  try {
    await daemonClient.call("project.reorder", { projectIds: nextIds });
  } catch (error) {
    applyProjectOrder(previousIds);
    console.error("Failed to save project order", error);
  }
}

function applyHidden(hiddenById: Record<string, boolean>): void {
  updateCachedProjects((draft) => {
    for (const project of draft) {
      const hidden = hiddenById[project.id];
      if (hidden !== undefined) project.hidden = hidden;
    }
  });
}

/**
 * Shows exactly the given projects and hides the rest. The navigator updates at once; a failed write restores the previous
 * visibility of the projects it changed.
 */
export async function setVisibleProjectIds(projectIds: string[] | ((currentIds: string[]) => string[])): Promise<void> {
  const visible = new Set(typeof projectIds === "function" ? projectIds(getVisibleProjectIds()) : projectIds);
  const changed = getProjects().filter((project) => Boolean(project.hidden) === visible.has(project.id));
  if (changed.length === 0) return;

  const hiddenById = Object.fromEntries(changed.map((project) => [project.id, !visible.has(project.id)]));
  applyHidden(hiddenById);
  try {
    await Promise.all(
      changed.map((project) =>
        daemonClient.call("project.update", { projectId: project.id, hidden: hiddenById[project.id] }),
      ),
    );
  } catch (error) {
    applyHidden(Object.fromEntries(changed.map((project) => [project.id, Boolean(project.hidden)])));
    console.error("Failed to save project visibility", error);
  }
}

/** Ensures one project's immutable task prefix and applies it to local state. */
export async function ensureProjectTaskPrefix(projectId: string): Promise<void> {
  const project = getProjects().find((candidate) => candidate.id === projectId);
  if (!project) {
    return;
  }

  try {
    const updatedProject = await daemonClient.call("project.ensureTaskPrefix", { projectId });
    if (!updatedProject.taskPrefix) {
      throw new Error("Backend project response is missing task prefix");
    }
    const taskPrefix = updatedProject.taskPrefix;
    updateCachedProjects((draft) => {
      const cached = draft.find((candidate) => candidate.id === projectId);
      if (cached) cached.taskPrefix = taskPrefix;
    });
  } catch (error) {
    console.error("Failed to ensure project task prefix", error);
    throw new Error(getErrorMessage(error));
  }
}

/** Promotes one git-local project and applies the authoritative response to local state. */
export async function promoteGitLocalProject(projectId: string, remoteUrl: string): Promise<void> {
  const project = getProjects().find((candidate) => candidate.id === projectId);
  if (project?.sourceType !== "git-local" || !remoteUrl.trim()) {
    return;
  }

  const scope = trackQueryScope();
  try {
    await daemonClient.call("project.promoteGit", { projectId, remoteUrl: remoteUrl.trim() });
    if (!scope.isCurrent()) return;
    await refreshProjects();
  } catch (error) {
    console.error("Failed to promote git-local project", { projectId, remoteUrl, error });
    throw new Error(getErrorMessage(error));
  } finally {
    scope.dispose();
  }
}

/**
 * Upgrades a folder project to a Git project in place, once its folder is a Git repository. The daemon keeps the
 * project's id and workspace and refuses a folder that is not a repository root; the refusal is thrown.
 */
export async function upgradeProjectToGit(projectId: string): Promise<void> {
  const scope = trackQueryScope();
  try {
    await daemonClient.call("project.upgradeToGit", { projectId });
    if (!scope.isCurrent()) return;
    await refreshProjects();
  } catch (error) {
    console.error("Failed to upgrade project to Git", { projectId, error });
    throw new Error(getErrorMessage(error));
  } finally {
    scope.dispose();
  }
}
