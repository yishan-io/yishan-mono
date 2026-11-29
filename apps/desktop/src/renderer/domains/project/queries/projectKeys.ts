import type { QueryScope } from "@renderer/domains/session";
import type { WorkspaceItem } from "@renderer/domains/workspace";
import type { WorkspaceProjectRecord } from "../projectTypes";

/**
 * Project query keys and the cached snapshot shape. Kept free of runtime
 * imports so readers of the cache (projectLookups) never load the workspace
 * domain at runtime.
 */
export const projectKeys = {
  all: (scope: QueryScope) => [scope, "project"] as const,
  listWithWorkspaces: (scope: QueryScope) => [...projectKeys.all(scope), "list-with-workspaces"] as const,
};

/** One organization's projects and their live workspaces, as the navigator shows them. */
export type ProjectSnapshot = { projects: WorkspaceProjectRecord[]; workspaces: WorkspaceItem[] };

export const EMPTY_PROJECT_SNAPSHOT: ProjectSnapshot = { projects: [], workspaces: [] };
