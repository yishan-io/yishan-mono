/**
 * Workspace records as the daemon sends them (`apps/cli/internal/adapter/sqlite/workspace_types.go`):
 * an optional field is one Go leaves out when empty.
 */

export type WorkspaceRecord = {
  id: string;
  organizationId: string;
  projectId: string;
  nodeId: string;
  kind: "primary" | "worktree";
  status: "active" | "closed" | "provisioning";
  state: "active" | "error" | "closing";
  health?: "path-missing" | "not-worktree";
  branch?: string;
  sourceBranch?: string;
  /** The display name the user chose; absent shows the branch. */
  name?: string;
  localPath: string;
  createdAt: string;
  updatedAt: string;
};
