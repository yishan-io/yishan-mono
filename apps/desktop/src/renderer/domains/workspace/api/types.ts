/**
 * Workspace REST/DTO record types (Desktop 11 Phase 47 — moved from the
 * Renderer root `api/types.ts`; the root api directory keeps only the REST
 * transport).
 */

export type WorkspaceRecord = {
  id: string;
  organizationId: string;
  projectId: string;
  userId: string;
  nodeId: string;
  kind: "primary" | "worktree";
  status: "active" | "closed" | "provisioning";
  state?: "active" | "error" | "closing";
  health?: "path-missing" | "not-worktree";
  branch: string | null;
  sourceBranch: string | null;
  /** The display name the user chose; null shows the branch. */
  name?: string | null;
  localPath: string;
  createdAt: string;
  updatedAt: string;
};
