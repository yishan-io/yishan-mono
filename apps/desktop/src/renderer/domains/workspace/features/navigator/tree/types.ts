import type { NotificationTone } from "@renderer/ui/notification/notificationTone";
import type { ReactNode } from "react";
import type { WorkspaceAgentStatus } from "../../../state/workspaceStore";

export type TreeProject = {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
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
  /** A local folder's chosen icon and color; empty shows the plain folder icon. */
  icon?: string;
  color?: string;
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

/** Renders a workspace's git status (its pull request mark, how much it changed); Git provides it, App passes it in. */
export type RenderGitStatus = (workspaceId: string) => ReactNode;

/** Folds or unfolds one project. */
export type OnFold = (projectId: string, folded: boolean) => void;
