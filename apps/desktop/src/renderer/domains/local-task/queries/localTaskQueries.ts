import type { QueryScope } from "@renderer/domains/session";
import { queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { localTaskClient } from "../daemon/localTaskDaemonClient";
import { taskHubPreferenceClient } from "../daemon/taskHubPreferenceClient";
import type {
  LocalTask,
  LocalTaskFilters,
  LocalTaskLoadState,
  LocalTaskProjectDisplay,
  LocalTaskTagCatalogEntry,
  LocalTaskWorkspaceLink,
} from "../localTaskTypes";

export const localTaskKeys = {
  all: (scope: QueryScope) => [scope, "local-task"] as const,
  tagCatalog: (scope: QueryScope) => [...localTaskKeys.all(scope), "tag-catalog"] as const,
  templates: (scope: QueryScope) => [...localTaskKeys.all(scope), "templates"] as const,
  progressingCount: (scope: QueryScope) => [...localTaskKeys.all(scope), "progressing-count"] as const,
  task: (scope: QueryScope, taskId: string) => [...localTaskKeys.all(scope), "task", taskId] as const,
  details: (scope: QueryScope, taskId: string) => [...localTaskKeys.all(scope), "details", taskId] as const,
  contexts: (scope: QueryScope) => [...localTaskKeys.all(scope), "context"] as const,
  context: (scope: QueryScope, taskId: string) => [...localTaskKeys.contexts(scope), taskId] as const,
  workspaces: (scope: QueryScope) => [...localTaskKeys.all(scope), "workspace"] as const,
  workspace: (scope: QueryScope, workspaceId: string) => [...localTaskKeys.workspaces(scope), workspaceId] as const,
  linkCandidates: (scope: QueryScope, workspaceId: string) =>
    [...localTaskKeys.all(scope), "link-candidates", workspaceId] as const,
  hubs: (scope: QueryScope) => [...localTaskKeys.all(scope), "hub"] as const,
  hub: (scope: QueryScope, filters: LocalTaskFilters, searchQuery: string) =>
    [...localTaskKeys.hubs(scope), { filters, searchQuery }] as const,
  /**
   * The Task Hub filters. Outside the local-task prefix on purpose: without an
   * organization they live only in this cache, and a task-data invalidation
   * must not reset them.
   */
  hubFilters: (scope: QueryScope) => [scope, "local-task-hub-filters"] as const,
  /** Mutation key shared by every Local Task write, for the shared busy/error state. */
  mutation: (scope: QueryScope) => [...localTaskKeys.all(scope), "mutation"] as const,
};

export const localTaskQueries = {
  tagCatalog: (scope: QueryScope) =>
    queryOptions({ queryKey: localTaskKeys.tagCatalog(scope), queryFn: () => localTaskClient.listTagCatalog() }),
  templates: (scope: QueryScope) =>
    queryOptions({ queryKey: localTaskKeys.templates(scope), queryFn: () => localTaskClient.getTemplates() }),
  task: (scope: QueryScope, taskId: string) =>
    queryOptions({ queryKey: localTaskKeys.task(scope, taskId), queryFn: () => localTaskClient.get(taskId) }),
  /** The task with daemon-resolved project and workspace display metadata. */
  details: (scope: QueryScope, taskId: string) =>
    queryOptions({ queryKey: localTaskKeys.details(scope, taskId), queryFn: () => localTaskClient.getDetails(taskId) }),
  /** The task's derived Task Context paths and documents. */
  context: (scope: QueryScope, taskId: string) =>
    queryOptions({ queryKey: localTaskKeys.context(scope, taskId), queryFn: () => localTaskClient.getContext(taskId) }),
  /** How many tasks are in progress, for app-level indicators. */
  progressingCount: (scope: QueryScope) =>
    queryOptions({
      queryKey: localTaskKeys.progressingCount(scope),
      queryFn: async () => (await localTaskClient.list({ status: ["progressing"] })).length,
    }),
  /**
   * The saved Task Hub filters of the organization. Without an organization
   * there is nothing to load; filters start empty and stay in memory.
   */
  hubFilters: (scope: QueryScope) =>
    queryOptions({
      queryKey: localTaskKeys.hubFilters(scope),
      queryFn: async (): Promise<LocalTaskFilters> =>
        scope.organizationId
          ? normalizeHubFilters((await taskHubPreferenceClient.load(scope.organizationId)).filters)
          : {},
      staleTime: Number.POSITIVE_INFINITY,
    }),
  /** The Task Hub list for the given filters and search text. */
  hub: (scope: QueryScope, filters: LocalTaskFilters, searchQuery: string) =>
    queryOptions({
      queryKey: localTaskKeys.hub(scope, filters, searchQuery),
      queryFn: async (): Promise<TaskHubProjection> => {
        // Tag filters are conjunctive. One unavailable ID makes the saved intent
        // unsatisfiable; never send an empty replacement that would match all tasks.
        const catalog = filters.tagIds?.length ? await localTaskClient.listTagCatalog() : [];
        const hasMissingTag = filters.tagIds?.some((id) => !catalog.some((tag) => tag.id === id));
        if (hasMissingTag) return { tasks: [], projectsById: {} };
        const { tasks, projectsById } = await localTaskClient.listProjection(filters, searchQuery);
        return { tasks, projectsById };
      },
    }),
  /** The tasks a workspace links to, with the full link history. */
  workspace: (scope: QueryScope, workspaceId: string) =>
    queryOptions({
      queryKey: localTaskKeys.workspace(scope, workspaceId),
      queryFn: async (): Promise<WorkspaceLocalTasks> => {
        const [tasks, links] = await Promise.all([
          localTaskClient.list({ workspaceId }),
          localTaskClient.listWorkspaceLinks(workspaceId),
        ]);
        return { tasks, links };
      },
    }),
  /** Tasks that can be linked to a workspace: every task it is not currently linked to. */
  linkCandidates: (scope: QueryScope, workspaceId: string) =>
    queryOptions({
      queryKey: localTaskKeys.linkCandidates(scope, workspaceId),
      queryFn: async () => {
        const [tasks, links] = await Promise.all([
          localTaskClient.list(),
          localTaskClient.listWorkspaceLinks(workspaceId),
        ]);
        return excludeLinkedTasks(tasks, links, workspaceId);
      },
    }),
};

/** The Task Hub list with daemon-resolved project display metadata. */
export type TaskHubProjection = { tasks: LocalTask[]; projectsById: Record<string, LocalTaskProjectDisplay> };

/** A copy of the filters without an empty status list, so equal intents share one cache key. */
export function normalizeHubFilters(filters: LocalTaskFilters): LocalTaskFilters {
  const { status, ...remainingFilters } = filters;
  const snapshot: LocalTaskFilters = status?.length ? { ...remainingFilters, status: [...status] } : remainingFilters;
  if (snapshot.tags) snapshot.tags = [...snapshot.tags];
  if (snapshot.tagIds) snapshot.tagIds = [...snapshot.tagIds];
  return snapshot;
}

/** A workspace's linked tasks and link history. */
export type WorkspaceLocalTasks = { tasks: LocalTask[]; links: LocalTaskWorkspaceLink[] };

/** The tasks not currently linked to the workspace; any past link status still counts as unlinked. */
export function excludeLinkedTasks(
  tasks: LocalTask[],
  links: LocalTaskWorkspaceLink[],
  workspaceId: string,
): LocalTask[] {
  const linkedTaskIds = new Set(
    links
      .filter((link) => link.workspaceId === workspaceId && link.unlinkedAt === null)
      .map((link) => link.localTaskId),
  );
  return tasks.filter((task) => !linkedTaskIds.has(task.id));
}

/** A task some cached hub or workspace list already holds, used to show a detail at once. */
export function findCachedTask(client: QueryClient, scope: QueryScope, taskId: string): LocalTask | undefined {
  const lists = [
    ...client.getQueriesData<TaskHubProjection>({ queryKey: localTaskKeys.hubs(scope) }),
    ...client.getQueriesData<WorkspaceLocalTasks>({ queryKey: localTaskKeys.workspaces(scope) }),
  ];
  for (const [, data] of lists) {
    const task = data?.tasks.find((candidate) => candidate.id === taskId);
    if (task) return task;
  }
  return undefined;
}

/** Replaces the catalog entry with the same key, or appends it. */
export function upsertTagCatalogEntry(
  catalog: LocalTaskTagCatalogEntry[] | undefined,
  entry: LocalTaskTagCatalogEntry,
): LocalTaskTagCatalogEntry[] {
  const current = catalog ?? [];
  return current.some((tag) => tag.key === entry.key)
    ? current.map((tag) => (tag.key === entry.key ? entry : tag))
    : [...current, entry];
}

/** Applies a rename: the renamed tag replaces both its old entry and a merged-away one. */
export function renameTagCatalogEntry(
  catalog: LocalTaskTagCatalogEntry[] | undefined,
  renamedTag: LocalTaskTagCatalogEntry,
  removedTagId: string | undefined,
): LocalTaskTagCatalogEntry[] {
  const replacedTagId = removedTagId ?? renamedTag.id;
  const remaining = (catalog ?? []).filter((tag) => tag.id !== replacedTagId);
  return remaining.some((tag) => tag.id === renamedTag.id)
    ? remaining.map((tag) => (tag.id === renamedTag.id ? renamedTag : tag))
    : [...remaining, renamedTag];
}

export function removeTagCatalogEntry(
  catalog: LocalTaskTagCatalogEntry[] | undefined,
  tagId: string,
): LocalTaskTagCatalogEntry[] | undefined {
  return catalog?.filter((tag) => tag.id !== tagId);
}

/** Maps a query's status to the load states Local Task views render. */
export function toLoadState(query: {
  status: "pending" | "error" | "success";
  fetchStatus: string;
}): LocalTaskLoadState {
  if (query.status === "success") return "loaded";
  if (query.status === "error") return "error";
  return query.fetchStatus === "fetching" ? "loading" : "idle";
}

const TASK_CONTEXT_PREFIX = ".my-context/task-context/";

/**
 * The task ids whose Task Context documents a file change touched, or null
 * when the change carries no paths and every context may have changed.
 */
export function taskIdsForContextChanges(changedRelativePaths: string[] | undefined): string[] | null {
  if (!changedRelativePaths || changedRelativePaths.length === 0) return null;
  const taskIds = new Set<string>();
  for (const changedPath of changedRelativePaths) {
    const normalizedPath = changedPath.replaceAll("\\", "/").replace(/^\.\//, "");
    if (!normalizedPath.startsWith(TASK_CONTEXT_PREFIX)) continue;
    const taskId = normalizedPath.slice(TASK_CONTEXT_PREFIX.length).split("/")[0];
    if (taskId) taskIds.add(taskId);
  }
  return [...taskIds];
}
