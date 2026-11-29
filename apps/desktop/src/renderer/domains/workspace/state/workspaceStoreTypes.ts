/**
 * Workspace store state. Workspace data (project workspaces and local
 * folders) is daemon data in the query cache, read through workspaceLookups;
 * this store keeps only the navigator's visible workspace order.
 */
export type WorkspaceStoreState = {
  /** The navigator's visible workspace order, published by the navigator tree. */
  orderedWorkspaceIds: string[];
  setOrderedWorkspaceIds: (ids: string[]) => void;
};
