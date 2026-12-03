import { sessionStore } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { getProjects, getVisibleProjectIds } from "../../queries/projectLookups";
import { updateCachedProjects } from "../../queries/workspaceCache";

function applyHidden(hiddenById: Record<string, boolean>): void {
  updateCachedProjects((draft) => {
    for (const project of draft) {
      const hidden = hiddenById[project.id];
      if (hidden !== undefined) project.hidden = hidden;
    }
  });
}

/**
 * Shows exactly the given projects of the selected organization and hides the
 * rest. The navigator updates at once; a failed write restores the previous
 * visibility of the projects it changed.
 */
export async function setVisibleProjectIds(projectIds: string[] | ((currentIds: string[]) => string[])): Promise<void> {
  const organizationId = sessionStore.getState().selectedOrganizationId ?? "";
  const visible = new Set(typeof projectIds === "function" ? projectIds(getVisibleProjectIds()) : projectIds);
  const changed = getProjects().filter((project) => Boolean(project.hidden) === visible.has(project.id));
  if (!organizationId || changed.length === 0) return;

  const hiddenById = Object.fromEntries(changed.map((project) => [project.id, !visible.has(project.id)]));
  applyHidden(hiddenById);
  try {
    await Promise.all(
      changed.map((project) =>
        daemonClient.call("project.update", { organizationId, projectId: project.id, hidden: hiddenById[project.id] }),
      ),
    );
  } catch (error) {
    applyHidden(Object.fromEntries(changed.map((project) => [project.id, Boolean(project.hidden)])));
    console.error("Failed to save project visibility", error);
  }
}
