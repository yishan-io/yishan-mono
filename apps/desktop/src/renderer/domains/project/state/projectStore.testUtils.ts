import type { WorkspaceProjectRecord } from "../projectTypes";
import { projectStore } from "./projectStore";

/**
 * Test seeding for project data. Tests call these instead of writing the
 * project store, so the data source behind the project lookups can change
 * without touching them.
 *
 * Visibility follows the daemon model: a project is shown unless it is
 * hidden. visibleProjectIds, when given, hides every other project.
 */
export function seedProjects(
  projects: WorkspaceProjectRecord[],
  options: { visibleProjectIds?: string[]; loaded?: boolean } = {},
): void {
  const visible = options.visibleProjectIds ? new Set(options.visibleProjectIds) : undefined;
  const seeded = projects.map((project) => (visible ? { ...project, hidden: !visible.has(project.id) } : project));
  projectStore.setState({
    projects: seeded,
    displayProjectIds: seeded.filter((project) => !project.hidden).map((project) => project.id),
    isProjectsLoaded: options.loaded ?? true,
  });
}

/** Clears seeded projects. */
export function resetSeededProjects(): void {
  projectStore.setState({ projects: [], displayProjectIds: [], isProjectsLoaded: false });
}
