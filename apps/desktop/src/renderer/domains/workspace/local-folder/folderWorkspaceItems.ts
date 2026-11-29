import { getFileName } from "@shared/path/paths";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import type { WorkspaceHealth, WorkspaceItem, WorkspaceLifecycleState } from "../workspaceTypes";
import type { DaemonLocalFolder } from "./snapshotTypes";

const FOLDER_STATES = new Set<string>(["active", "error", "closing"]);
const FOLDER_HEALTHS = new Set<string>(["path-missing", "not-worktree"]);

function normalizeFolderState(state: string | undefined): WorkspaceLifecycleState | undefined {
  return state !== undefined && FOLDER_STATES.has(state) ? (state as WorkspaceLifecycleState) : undefined;
}

function normalizeFolderHealth(health: string | undefined): WorkspaceHealth | undefined {
  return health !== undefined && FOLDER_HEALTHS.has(health) ? (health as WorkspaceHealth) : undefined;
}

/** Maps a daemon local-folder record into a workspace list item on this node. */
export function toFolderWorkspaceItem(folder: DaemonLocalFolder, nodeId: string | null | undefined): WorkspaceItem {
  const path = folder.path?.trim() ?? "";
  const displayName = folder.name?.trim() || getFileName(path) || path;
  return {
    id: folder.id,
    projectId: LOCAL_FOLDER_PROJECT_ID,
    repoId: folder.id,
    name: displayName,
    title: displayName,
    sourceBranch: "",
    branch: "",
    summaryId: folder.id,
    worktreePath: path,
    nodeId: nodeId?.trim() || undefined,
    kind: "folder",
    status: "active",
    state: normalizeFolderState(folder.state),
    health: normalizeFolderHealth(folder.health),
  };
}

/** Maps the daemon's folder list in order, keeping the first record of a repeated id. */
export function toFolderWorkspaceItems(
  folders: DaemonLocalFolder[],
  nodeId: string | null | undefined,
): WorkspaceItem[] {
  const seen = new Set<string>();
  const items: WorkspaceItem[] = [];
  for (const folder of folders) {
    if (!folder?.id || seen.has(folder.id)) continue;
    seen.add(folder.id);
    items.push(toFolderWorkspaceItem(folder, nodeId));
  }
  return items;
}
