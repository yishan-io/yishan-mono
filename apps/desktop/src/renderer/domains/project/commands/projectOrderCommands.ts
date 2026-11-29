import { sessionStore } from "@renderer/domains/session";
import { saveProjectOrder } from "../daemon/projectDaemonClient";
import { moveId } from "../projectRules";
import { projectStore } from "../state/projectStore";

/**
 * Moves a project before or after another one. The navigator updates at once;
 * the whole organization order, hidden projects included, is then stored on
 * the daemon, and a failed write restores the previous order.
 */
export async function moveProject(draggedId: string, targetId: string, position: "before" | "after"): Promise<void> {
  const organizationId = sessionStore.getState().selectedOrganizationId?.trim() ?? "";
  const previousIds = projectStore.getState().projects.map((project) => project.id);
  const nextIds = moveId(previousIds, draggedId, targetId, position);
  if (!organizationId || nextIds === previousIds) return;

  projectStore.getState().setProjectOrder(nextIds);
  try {
    await saveProjectOrder(organizationId, nextIds);
  } catch (error) {
    projectStore.getState().setProjectOrder(previousIds);
    console.error("Failed to save project order", error);
  }
}
