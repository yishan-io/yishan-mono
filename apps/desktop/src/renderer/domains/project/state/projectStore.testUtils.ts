import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import type { WorkspaceProjectRecord } from "../projectTypes";
import { projectKeys } from "../queries/projectQueries";
import { EMPTY_PROJECT_SNAPSHOT, type ProjectSnapshot } from "../queries/projectSnapshot";

/**
 * Test seeding for project data. Writes the cached project snapshot of the
 * current session scope, which the project lookups read.
 *
 * Visibility follows the daemon model: a project is shown unless it is
 * hidden. visibleProjectIds, when given, hides every other project. loaded
 * false leaves the snapshot unloaded.
 */
export function seedProjects(
  projects: WorkspaceProjectRecord[],
  options: { visibleProjectIds?: string[]; loaded?: boolean } = {},
): void {
  const queryKey = projectKeys.listWithWorkspaces(getQueryScope());
  if (options.loaded === false) {
    rendererQueryClient.removeQueries({ queryKey, exact: true });
    return;
  }
  const visible = options.visibleProjectIds ? new Set(options.visibleProjectIds) : undefined;
  const seeded = projects.map((project) => (visible ? { ...project, hidden: !visible.has(project.id) } : project));
  rendererQueryClient.setQueryData<ProjectSnapshot>(queryKey, (snapshot) => ({
    ...(snapshot ?? EMPTY_PROJECT_SNAPSHOT),
    projects: seeded,
  }));
}

/** Clears seeded projects. */
export function resetSeededProjects(): void {
  rendererQueryClient.removeQueries({ queryKey: projectKeys.listWithWorkspaces(getQueryScope()), exact: true });
}
