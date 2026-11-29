import type {
  LocalTask,
  LocalTaskFilters,
  LocalTaskLoadState,
  LocalTaskProjectDisplay,
  LocalTaskTagCatalogEntry,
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
  selectedWorkspaceTaskId: string | null;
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
  selectWorkspaceTask: (taskId: string) => void;
  beginMutation: () => void;
  finishMutation: (error?: string) => void;
  upsertTaskEntity: (task: LocalTask) => void;
  reconcileTaskStatus: (task: LocalTask) => void;
};
