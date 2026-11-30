/**
 * Local Task client state. Daemon data (tasks, lists, filters, catalogs)
 * lives in the query cache; see queries/localTaskQueries.ts.
 */
export type LocalTaskStoreState = {
  /** Task Hub search text; memory-only, never saved. */
  hubSearchQuery: string;
  /** The workspace-linked task highlighted in the workspace task list. */
  selectedWorkspaceTaskId: string | null;
  setHubSearchQuery: (query: string) => void;
  selectWorkspaceTask: (taskId: string) => void;
};
