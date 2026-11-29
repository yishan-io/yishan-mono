import { sessionStore } from "@renderer/domains/session";
import { updateProject } from "../daemon/projectDaemonClient";
import { projectStore } from "../state/projectStore";

/**
 * Shows exactly the given projects of the selected organization and hides the
 * rest. The navigator updates at once; a failed write restores the previous
 * visibility of the projects it changed.
 */
export async function setVisibleProjectIds(projectIds: string[] | ((currentIds: string[]) => string[])): Promise<void> {
  const organizationId = sessionStore.getState().selectedOrganizationId?.trim() ?? "";
  const { projects, displayProjectIds } = projectStore.getState();
  const visible = new Set(typeof projectIds === "function" ? projectIds(displayProjectIds) : projectIds);
  const changed = projects.filter((project) => Boolean(project.hidden) === visible.has(project.id));
  if (!organizationId || changed.length === 0) return;

  const hiddenById = Object.fromEntries(changed.map((project) => [project.id, !visible.has(project.id)]));
  projectStore.getState().setProjectsHidden(hiddenById);
  try {
    await Promise.all(
      changed.map((project) => updateProject(organizationId, project.id, { hidden: hiddenById[project.id] })),
    );
  } catch (error) {
    projectStore
      .getState()
      .setProjectsHidden(Object.fromEntries(changed.map((project) => [project.id, Boolean(project.hidden)])));
    console.error("Failed to save project visibility", error);
  }
}
