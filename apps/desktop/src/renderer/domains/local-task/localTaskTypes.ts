import type {
  ContextFile,
  LocalTaskCreateParams,
  LocalTaskListParams,
  LocalTaskUpdateParams,
  Task,
  WorkspaceDisplay,
} from "@shared/contracts/generated/daemon";

/** Local Task lifecycle state returned by the daemon. */
export type LocalTaskStatus = Task["status"];

/** Local Task priority returned by the daemon. */
export type LocalTaskPriority = Task["priority"];

/** A Task Context document name supplied by the daemon. */
export type LocalTaskContextFileName = ContextFile["name"];

/** Workspace kind emitted by localTask.getDetails. */
export type LocalTaskWorkspaceDisplayKind = WorkspaceDisplay["kind"];

/** Persisted workspace lifecycle status emitted by localTask.getDetails. */
export type LocalTaskWorkspaceDisplayStatus = WorkspaceDisplay["status"];

/** Hub filters narrow the generated status array to known statuses. */
export type LocalTaskFilters = Omit<LocalTaskListParams, "status"> & { status?: LocalTaskStatus[] };

/** Creation metadata using the UI's stable tag IDs rather than wire tagRefs. */
export type CreateLocalTaskInput = Omit<LocalTaskCreateParams, "tagRefs"> & { tagIds?: string[] };

/** Mutable metadata using the UI's stable tag IDs rather than wire tagRefs. */
export type UpdateLocalTaskInput = Omit<LocalTaskUpdateParams, "id" | "tagRefs"> & { tagIds?: string[] };

/** Loading state shared by Local Task data projections. */
export type LocalTaskLoadState = "idle" | "loading" | "loaded" | "error";
