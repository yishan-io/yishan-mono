import type {
  LocalTask,
  LocalTaskFilters,
  LocalTaskLoadState,
  LocalTaskProjectDisplay,
  LocalTaskTagCatalogEntry,
  LocalTaskWorkspaceLink,
} from "../localTaskTypes";

/** Mutable Local Task state and synchronous mutation actions. */
export type LocalTaskStoreState = {
  taskById: Record<string, LocalTask>;
  hubTasks: LocalTask[];
  hubProjectDisplayById: Record<string, LocalTaskProjectDisplay>;
  hubFilters: LocalTaskFilters;
  hubSearchQuery: string;
  hubLoadState: LocalTaskLoadState;
  hubError: string | null;
  selectedWorkspaceId: string | null;
  selectedWorkspaceTaskId: string | null;
  workspaceTasks: LocalTask[];
  workspaceLinks: LocalTaskWorkspaceLink[];
  workspaceLoadState: LocalTaskLoadState;
  workspaceError: string | null;
  linkCandidateWorkspaceId: string | null;
  linkCandidateTasks: LocalTask[];
  linkCandidateLoadState: LocalTaskLoadState;
  linkCandidateError: string | null;
  pendingMutationCount: number;
  isMutationLoading: boolean;
  mutationError: string | null;
  setHubFilters: (filters: LocalTaskFilters) => void;
  reconcileHubTagFilter: (removedTagId: string, survivingTagId?: string) => void;
  setHubSearchQuery: (query: string) => void;
  /** Patches tag refs on cached tasks after a tag is renamed (renamedTag) or deleted. */
  reconcileTaskTagRefs: (removedTagId: string, renamedTag?: LocalTaskTagCatalogEntry) => void;
  beginHubLoad: () => number;
  setHubResults: (
    requestId: number,
    tasks: LocalTask[],
    projectDisplayById: Record<string, LocalTaskProjectDisplay>,
  ) => void;
  setHubError: (requestId: number, error: string) => void;
  beginWorkspaceLoad: (workspaceId: string) => number;
  clearSelectedWorkspace: () => void;
  selectWorkspaceTask: (taskId: string) => void;
  setWorkspaceData: (
    requestId: number,
    workspaceId: string,
    tasks: LocalTask[],
    links: LocalTaskWorkspaceLink[],
  ) => void;
  setWorkspaceError: (requestId: number, workspaceId: string, error: string) => void;
  beginLinkCandidateLoad: (workspaceId: string) => number;
  setLinkCandidates: (requestId: number, workspaceId: string, tasks: LocalTask[]) => void;
  setLinkCandidateError: (requestId: number, workspaceId: string, error: string) => void;
  beginMutation: () => void;
  finishMutation: (error?: string) => void;
  upsertTaskEntity: (task: LocalTask) => void;
  invalidateTaskListProjections: () => {
    workspaceId: string | null;
    linkCandidateWorkspaceId: string | null;
  };
  reconcileTaskStatus: (task: LocalTask) => void;
};
