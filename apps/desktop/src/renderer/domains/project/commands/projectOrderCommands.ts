import { sessionStore } from "@renderer/domains/session";
import { saveProjectOrder } from "../daemon/projectDaemonClient";
import { moveId } from "../projectRules";
import { getProjects } from "../state/projectLookups";
import { updateProjectSnapshot } from "./projectSnapshotCache";

function applyProjectOrder(projectIds: string[]): void {
  const rank = new Map(projectIds.map((id, index) => [id, index]));
  updateProjectSnapshot((draft) => {
    draft.projects.sort(
      (a, b) => (rank.get(a.id) ?? Number.POSITIVE_INFINITY) - (rank.get(b.id) ?? Number.POSITIVE_INFINITY),
    );
  });
}

/**
 * Moves a project before or after another one. The navigator updates at once;
 * the whole organization order, hidden projects included, is then stored on
 * the daemon, and a failed write restores the previous order.
 */
export async function moveProject(draggedId: string, targetId: string, position: "before" | "after"): Promise<void> {
  const organizationId = sessionStore.getState().selectedOrganizationId?.trim() ?? "";
  const previousIds = getProjects().map((project) => project.id);
  const nextIds = moveId(previousIds, draggedId, targetId, position);
  if (!organizationId || nextIds === previousIds) return;

  applyProjectOrder(nextIds);
  try {
    await saveProjectOrder(organizationId, nextIds);
  } catch (error) {
    applyProjectOrder(previousIds);
    console.error("Failed to save project order", error);
  }
}
