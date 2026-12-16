import type { NotificationTone } from "@renderer/ui/notification/notificationTone";
import type { ReactNode } from "react";
import type { WorkspaceAgentStatus } from "../../../state/workspaceStore";

export type TreeProject = {
  id: string;
  name: string;
  icon?: string | null;
  color?: string | null;
  /**
   * A folder project's one workspace (its primary). The project's row stands for it: a click opens it, and the row
   * shows its agent and error state. Unset for a git project, whose workspaces are rows of their own.
   */
  folderWorkspace?: TreeWorkspace;
};

export type TreeWorkspace = {
  id: string;
  name: string;
  /** The project the row shows under. */
  projectId: string;
  kind?: "managed" | "local";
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

/** A project row knows how many workspaces it holds, to show the count while it is folded. */
export type ProjectRow = RowBase & { kind: "project"; project: TreeProject; workspaceCount: number };
export type WorkspaceRow = RowBase & { kind: "workspace"; workspace: TreeWorkspace };
export type TreeRow = ProjectRow | WorkspaceRow;

/** Renders a workspace's git status (its pull request mark, how much it changed); Git provides it, App passes it in. */
export type RenderGitStatus = (workspaceId: string) => ReactNode;

/** Folds or unfolds one project. */
export type OnFold = (projectId: string, folded: boolean) => void;
