import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { projectPath } from "../../../projectRules";
import { getProject } from "../../../state/projectLookups";

/** Whether the navigator shows a workspace as its project's local checkout. */
export function isLocalCheckout(workspace: WorkspaceRecord): boolean {
  if (workspace.kind === "primary") return true;
  const project = getProject(workspace.projectId);
  return Boolean(project && workspace.localPath && workspace.localPath === projectPath(project));
}
