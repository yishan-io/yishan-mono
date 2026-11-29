/**
 * Project records as the daemon sends them (`apps/cli/internal/adapter/sqlite/project_types.go`):
 * an optional field is one Go leaves out when empty.
 */

import type { WorkspaceRecord } from "@renderer/domains/workspace";

export type ProjectCommandRecord = {
  name: string;
  command: string;
};

export type ProjectRecord = {
  id: string;
  name: string;
  sourceType: "git" | "git-local" | "unknown";
  repoProvider?: string;
  repoUrl?: string;
  repoKey?: string;
  icon: string;
  color: string;
  setupScript: string;
  postScript: string;
  /** Null when the project has none (a nil Go slice). */
  commands: ProjectCommandRecord[] | null;
  contextEnabled: boolean;
  taskPrefix: string | null;
  /** Hidden projects stay in the list but are left out of the navigator. */
  hidden: boolean;
  organizationId: string;
  createdByUserId?: string;
  createdAt: string;
  updatedAt: string;
};

export type ProjectWithWorkspacesRecord = ProjectRecord & {
  workspaces: WorkspaceRecord[];
};
