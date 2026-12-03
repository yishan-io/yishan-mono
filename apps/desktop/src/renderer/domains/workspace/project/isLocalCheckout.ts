import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { getProject } from "../queries/projectLookups";
import { projectPath } from "./projectRules";

/** Whether a workspace is shown as its project's local checkout. */
export function isLocalCheckout(workspace: WorkspaceRecord): boolean {
  if (workspace.kind === "primary") return true;
  const project = getProject(workspace.projectId);
  return Boolean(project && workspace.localPath && workspace.localPath === projectPath(project));
}
