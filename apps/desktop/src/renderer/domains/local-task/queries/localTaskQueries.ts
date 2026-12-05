import { PREFERENCE_SCOPE } from "@renderer/domains/preferences";
import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type {
  Task as LocalTask,
  LocalTaskListParams,
  ProjectDisplay,
  WorkspaceLink,
} from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

/** Loading state shared by Local Task data projections. */
export type LocalTaskLoadState = "idle" | "loading" | "loaded" | "error";

/** The daemon preference that holds an organization's Task Hub filters. */
export const HUB_FILTER_PREFERENCE = "task.filter";

export const localTaskKeys = {
  all: (scope: QueryScope) => [scope, "local-task"] as const,
  tagCatalog: (scope: QueryScope) => [...localTaskKeys.all(scope), "tag-catalog"] as const,
  templates: (scope: QueryScope) => [...localTaskKeys.all(scope), "templates"] as const,
  progressingCount: (scope: QueryScope) => [...localTaskKeys.all(scope), "progressing-count"] as const,
  task: (scope: QueryScope, taskId: string) => [...localTaskKeys.all(scope), "task", taskId] as const,
  details: (scope: QueryScope, taskId: string) => [...localTaskKeys.all(scope), "details", taskId] as const,
  contexts: (scope: QueryScope) => [...localTaskKeys.all(scope), "context"] as const,
  context: (scope: QueryScope, taskId: string) => [...localTaskKeys.contexts(scope), taskId] as const,
  document: (scope: QueryScope, taskId: string, document: string) =>
    [...localTaskKeys.context(scope, taskId), "document", document] as const,
  workspaces: (scope: QueryScope) => [...localTaskKeys.all(scope), "workspace"] as const,
  workspace: (scope: QueryScope, workspaceId: string) => [...localTaskKeys.workspaces(scope), workspaceId] as const,
  linkCandidates: (scope: QueryScope, workspaceId: string) =>
    [...localTaskKeys.all(scope), "link-candidates", workspaceId] as const,
  hubs: (scope: QueryScope) => [...localTaskKeys.all(scope), "hub"] as const,
  hub: (scope: QueryScope, filters: LocalTaskListParams, searchQuery: string) =>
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
    queryOptions({
      queryKey: localTaskKeys.tagCatalog(scope),
      queryFn: () => daemonClient.call("localTask.listTagCatalog", {}),
    }),
  templates: (scope: QueryScope) =>
    queryOptions({
      queryKey: localTaskKeys.templates(scope),
      queryFn: () => daemonClient.call("localTask.getTemplates", {}),
    }),
  task: (scope: QueryScope, taskId: string) =>
    queryOptions({
      queryKey: localTaskKeys.task(scope, taskId),
      queryFn: () => daemonClient.call("localTask.get", { id: taskId }),
    }),
  /** The task with daemon-resolved project and workspace display metadata. */
  details: (scope: QueryScope, taskId: string) =>
    queryOptions({
      queryKey: localTaskKeys.details(scope, taskId),
      queryFn: () => daemonClient.call("localTask.getDetails", { id: taskId }),
    }),
  /** The task's derived Task Context paths and documents. */
  context: (scope: QueryScope, taskId: string) =>
    queryOptions({
      queryKey: localTaskKeys.context(scope, taskId),
      queryFn: () => daemonClient.call("localTask.getContextDetails", { id: taskId }),
    }),
  /** One Task Context document, such as "plan", read through the daemon. */
  document: (scope: QueryScope, taskId: string, document: string) =>
    queryOptions({
      queryKey: localTaskKeys.document(scope, taskId, document),
      queryFn: () => daemonClient.call("localTask.readDocument", { id: taskId, document }),
    }),
  /** How many tasks are in progress, for app-level indicators. */
  progressingCount: (scope: QueryScope) =>
    queryOptions({
      queryKey: localTaskKeys.progressingCount(scope),
      queryFn: async () => (await daemonClient.call("localTask.list", { status: ["progressing"] })).length,
    }),
  /** The saved Task Hub filters. */
  hubFilters: (scope: QueryScope) =>
    queryOptions({
      queryKey: localTaskKeys.hubFilters(scope),
      queryFn: loadHubFilters,
      staleTime: Number.POSITIVE_INFINITY,
    }),
  /** The Task Hub list for the given filters and search text. */
  hub: (scope: QueryScope, filters: LocalTaskListParams, searchQuery: string) =>
    queryOptions({
      queryKey: localTaskKeys.hub(scope, filters, searchQuery),
      queryFn: async (): Promise<TaskHubProjection> => {
        // Tag filters are conjunctive. One unavailable ID makes the saved intent
        // unsatisfiable; never send an empty replacement that would match all tasks.
        const catalog = filters.tagIds?.length ? await daemonClient.call("localTask.listTagCatalog", {}) : [];
        const hasMissingTag = filters.tagIds?.some((id) => !catalog.some((tag) => tag.id === id));
        if (hasMissingTag) return { tasks: [], projectsById: {} };
        const { tasks, projectsById } = await daemonClient.call("localTask.listProjection", {
          ...filters,
          ...(searchQuery ? { query: searchQuery } : {}),
        });
        return { tasks, projectsById };
      },
    }),
  /** The tasks a workspace links to, with the full link history. */
  workspace: (scope: QueryScope, workspaceId: string) =>
    queryOptions({
      queryKey: localTaskKeys.workspace(scope, workspaceId),
      queryFn: async (): Promise<WorkspaceLocalTasks> => {
        const [tasks, links] = await Promise.all([
          daemonClient.call("localTask.list", { workspaceId }),
          daemonClient.call("localTask.listWorkspaceLinks", { workspaceId }),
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
          daemonClient.call("localTask.list", {}),
          daemonClient.call("localTask.listWorkspaceLinks", { workspaceId }),
        ]);
        return excludeLinkedTasks(tasks, links, workspaceId);
      },
    }),
};

/** The Task Hub list with daemon-resolved project display metadata. */
export type TaskHubProjection = { tasks: LocalTask[]; projectsById: Record<string, ProjectDisplay> };

/** A copy of the filters without an empty status list, so equal intents share one cache key. */
export function normalizeHubFilters(filters: LocalTaskListParams): LocalTaskListParams {
  const { status, ...remainingFilters } = filters;
  const snapshot: LocalTaskListParams = status?.length
    ? { ...remainingFilters, status: [...status] }
    : remainingFilters;
  if (snapshot.tags) snapshot.tags = [...snapshot.tags];
  if (snapshot.tagIds) snapshot.tagIds = [...snapshot.tagIds];
  return snapshot;
}

/** The stored filters; the daemon keeps them as opaque JSON, so another shape counts as no stored filters. */
async function loadHubFilters(): Promise<LocalTaskListParams> {
  const { value } = await daemonClient.call("preferences.get", { scope: PREFERENCE_SCOPE, key: HUB_FILTER_PREFERENCE });
  const filters = (value as { filters?: LocalTaskListParams } | null | undefined)?.filters;
  return filters && typeof filters === "object" ? normalizeHubFilters(filters) : {};
}

/** A workspace's linked tasks and link history. */
export type WorkspaceLocalTasks = { tasks: LocalTask[]; links: WorkspaceLink[] };

/** The tasks not currently linked to the workspace; any past link status still counts as unlinked. */
export function excludeLinkedTasks(tasks: LocalTask[], links: WorkspaceLink[], workspaceId: string): LocalTask[] {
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

/** Maps a query's status to the load states Local Task views render. */
export function toLoadState(query: {
  status: "pending" | "error" | "success";
  fetchStatus: string;
}): LocalTaskLoadState {
  if (query.status === "success") return "loaded";
  if (query.status === "error") return "error";
  return query.fetchStatus === "fetching" ? "loading" : "idle";
}
