import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { projectPath } from "../project/projectRules";
import { getProject } from "./projectLookups";

/** Whether a workspace is shown as its project's local checkout. */
export function isLocalCheckout(workspace: WorkspaceRecord): boolean {
  if (workspace.kind === "primary") return true;
  const project = getProject(workspace.projectId);
  return Boolean(project && workspace.localPath && workspace.localPath === projectPath(project));
}
