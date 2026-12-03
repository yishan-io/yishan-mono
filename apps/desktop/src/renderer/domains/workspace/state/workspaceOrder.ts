import { orderNavigatorWorkspaces } from "../navigation/navigatorOrder";
import { getVisibleProjects } from "./projectLookups";
import { getWorkspaces } from "./workspaceLookups";

/** The ids of the workspaces in the navigator, in its order (for next/previous and close selection). */
export function getNavigatorWorkspaceIds(): string[] {
  return orderNavigatorWorkspaces(getVisibleProjects(), getWorkspaces()).map((entry) => entry.workspace.id);
}
