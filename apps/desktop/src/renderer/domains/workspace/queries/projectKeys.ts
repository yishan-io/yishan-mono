import type { QueryScope } from "@renderer/domains/session";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";

/** Project query keys. Kept free of runtime imports so readers of the cache never load other Domains. */
export const projectKeys = {
  all: (scope: QueryScope) => [scope, "project"] as const,
  listWithWorkspaces: (scope: QueryScope) => [...projectKeys.all(scope), "list-with-workspaces"] as const,
};

export const EMPTY_PROJECTS: ProjectWithWorkspaces[] = [];
