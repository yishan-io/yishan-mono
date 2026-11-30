import type {
  ContextDetails,
  ContextFile,
  LocalTaskTemplatesResult as DaemonLocalTaskTemplatesResult,
  Details,
  ListProjection,
  LocalTaskCreateParams,
  LocalTaskListParams,
  LocalTaskRenameTagResult,
  LocalTaskSetTemplatesParams,
  LocalTaskUpdateParams,
  ProjectDisplay,
  SearchResult,
  Tag,
  TagRef,
  Task,
  Template,
  WorkspaceDisplay,
  WorkspaceLink,
} from "@shared/contracts/generated/daemon";

/** Local Task lifecycle state returned by the daemon. */
export type LocalTaskStatus = Task["status"];

/** Local Task priority returned by the daemon. */
export type LocalTaskPriority = Task["priority"];

/** A personal Markdown template available when creating a Local Task. */
export type LocalTaskTemplate = Template;

/** The full task template collection and the agent default. */
export type LocalTaskTemplatesResult = DaemonLocalTaskTemplatesResult;

/** The full template collection and agent default accepted by the daemon. */
export type LocalTaskSetTemplatesInput = LocalTaskSetTemplatesParams;

/** Authoritative Local Task metadata returned by the local daemon. */
export type LocalTask = Task;

/** A Local Task metadata search result with its FTS rank. */
export type LocalTaskSearchResult = SearchResult;

/** Task Hub list response with daemon-resolved project display metadata. */
export type LocalTaskListProjection = ListProjection;

/** A Task Context document name supplied by the daemon. */
export type LocalTaskContextFileName = ContextFile["name"];

/** One existing filesystem document in a Local Task's context. */
export type LocalTaskContextFile = ContextFile;

/** Derived filesystem locations and existing Task Context documents. */
export type LocalTaskContextDetails = ContextDetails;

/** Daemon-resolved project display metadata for a Local Task detail view. */
export type LocalTaskProjectDisplay = ProjectDisplay;

/** Workspace kind emitted by localTask.getDetails. */
export type LocalTaskWorkspaceDisplayKind = WorkspaceDisplay["kind"];

/** Persisted workspace lifecycle status emitted by localTask.getDetails. */
export type LocalTaskWorkspaceDisplayStatus = WorkspaceDisplay["status"];

/** Daemon-resolved workspace display metadata for a Local Task detail view. */
export type LocalTaskWorkspaceDisplay = WorkspaceDisplay;

/** Detail projection containing a task and resolved display relationships. */
export type LocalTaskDetails = Details;

/** One historical relationship between a Local Task and a local workspace. */
export type LocalTaskWorkspaceLink = WorkspaceLink;

/** Hub filters use arrays, although the daemon also accepts a scalar status. */
export type LocalTaskFilters = Omit<LocalTaskListParams, "status"> & { status?: LocalTaskStatus[] };

/** One stable catalog tag reference assigned to a Local Task. */
export type LocalTaskTagRef = TagRef;

/** Result of a tag rename, including a possible merge. */
export type LocalTaskTagRenameResult = LocalTaskRenameTagResult;

/** Creation metadata using the UI's stable tag IDs rather than wire tagRefs. */
export type CreateLocalTaskInput = Omit<LocalTaskCreateParams, "tagRefs"> & { tagIds?: string[] };

/** Mutable metadata using the UI's stable tag IDs rather than wire tagRefs. */
export type UpdateLocalTaskInput = Omit<LocalTaskUpdateParams, "id" | "tagRefs"> & { tagIds?: string[] };

/** Loading state shared by Local Task data projections. */
export type LocalTaskLoadState = "idle" | "loading" | "loaded" | "error";

/** One daemon-owned global Local Task tag catalog entry. */
export type LocalTaskTagCatalogEntry = Tag;
