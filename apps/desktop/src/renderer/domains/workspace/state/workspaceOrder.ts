import { filterVisibleProjects, getProjects, getVisibleProjectIds } from "@renderer/domains/project";
import { orderNavigatorWorkspaces } from "../navigatorOrder";
import { getWorkspaces } from "./workspaceLookups";

/** The ids of the workspaces in the navigator, in its order (for next/previous and close selection). */
export function getNavigatorWorkspaceIds(): string[] {
  const visibleProjects = filterVisibleProjects(getProjects(), getVisibleProjectIds());
  return orderNavigatorWorkspaces(visibleProjects, getWorkspaces()).map((entry) => entry.workspace.id);
}
