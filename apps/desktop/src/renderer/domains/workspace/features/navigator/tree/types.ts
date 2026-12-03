import type { NotificationTone } from "@renderer/ui/notification/notificationTone";
import type { WorkspaceAgentStatus } from "../../../state/workspaceStatusStore";

export type TreeProject = {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
  /** False for non-git projects; hides workspace-creation affordances. */
  supportsGitFeatures?: boolean;
  /** Synthetic "Local Folders" group row; never a real project. */
  isLocalFolderGroup?: boolean;
};

export type TreeWorkspace = {
  id: string;
  name: string;
  /** The project the row shows under; LOCAL_FOLDER_PROJECT_ID for a local folder. */
  projectId: string;
  kind?: "managed" | "local";
  /** Non-git local folder workspace rendered under the synthetic group. */
  isLocalFolder?: boolean;
  additions?: number;
  deletions?: number;
  runtimeStatus?: WorkspaceAgentStatus;
  notificationTone?: NotificationTone;
  isCreating?: boolean;
  lifecycleState?: string;
  health?: string;
};

type RowBase = {
  id: string;
  parentId: string | null;
  depth: number;
  hasChildren: boolean;
  isExpanded: boolean;
};

export type ProjectRow = RowBase & { kind: "project"; project: TreeProject };
export type WorkspaceRow = RowBase & { kind: "workspace"; workspace: TreeWorkspace };
export type TreeRow = ProjectRow | WorkspaceRow;

/** Folds or unfolds one project. */
export type OnFold = (projectId: string, folded: boolean) => void;
