import { useProject } from "../state/projectLookups";
import { useWorkspace } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { resolveWorkspaceProjectId } from "../workspaceTypes";

/** The selected workspace and its project; the id is known before the workspace has loaded. */
export function useSelectedWorkspace() {
  const workspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const workspace = useWorkspace(workspaceId);
  const project = useProject(workspace ? resolveWorkspaceProjectId(workspace) : undefined);
  return { workspaceId, workspace, project };
}
