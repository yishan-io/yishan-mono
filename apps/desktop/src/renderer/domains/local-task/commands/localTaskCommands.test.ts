import type { Task, WorkspaceLink } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@shared/ids/generateId", () => ({ generateId: () => "generated-task-id" }));
import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { localTaskWrites } from "../hooks/useLocalTaskMutations.testUtils";
import { localTaskKeys, localTaskQueries } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";
import { refreshLocalTaskContextsForFileChanges, refreshProgressingLocalTaskCount } from "./localTaskCommands";

const {
  createLocalTask,
  linkLocalTaskWorkspace,
  setLocalTaskHubFilters,
  unlinkLocalTaskWorkspace,
  updateLocalTask,
  updateLocalTaskStatus,
  updateLocalTaskTagColor,
} = localTaskWrites;

const rpc = vi.hoisted(() => ({
  "localTask.create": vi.fn(),
  "localTask.get": vi.fn(),
  "localTask.getDetails": vi.fn(),
  "localTask.list": vi.fn(),
  "localTask.listProjection": vi.fn(),
  "localTask.search": vi.fn(),
  "localTask.listTags": vi.fn(),
  "localTask.listTagCatalog": vi.fn(),
  "localTask.updateTagColor": vi.fn(),
  "localTask.createTag": vi.fn(),
  "localTask.renameTag": vi.fn(),
  "localTask.deleteTag": vi.fn(),
  "localTask.update": vi.fn(),
  "localTask.getContextDetails": vi.fn(),
  "localTask.linkWorkspace": vi.fn(),
  "localTask.unlinkWorkspace": vi.fn(),
  "localTask.updateWorkspaceLinkStatus": vi.fn(),
  "localTask.listWorkspaceLinks": vi.fn(),
  "localTask.listTaskLinks": vi.fn(),
}));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => rpc);
});

const initialState = localTaskStore.getState();

function createDeferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void } {
  let resolve: ((value: T) => void) | undefined;
  let reject: ((error: unknown) => void) | undefined;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  if (!resolve || !reject) throw new Error("deferred promise callbacks were not initialized");
  return { promise, resolve, reject };
}

const task: Task = {
  id: "task-1",
  key: "TASK-1",
  projectId: null,
  title: "Task",
  description: "",
  status: "progressing",
  priority: "medium",
  createdAt: "created",
  updatedAt: "updated",
  completedAt: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};

const link: WorkspaceLink = {
  id: "link-1",
  localTaskId: "task-1",
  workspaceId: "workspace-1",
  status: "progressing",
  linkedAt: "linked",
  unlinkedAt: null,
};

beforeEach(() => {
  vi.mocked(rpc["localTask.listProjection"]).mockResolvedValue({ tasks: [task], projectsById: {}, total: 1 });
});

afterEach(() => {
  localTaskStore.setState(initialState, true);
  rendererQueryClient.clear();
  vi.clearAllMocks();
});

const tagCatalogKey = () => localTaskKeys.tagCatalog(getQueryScope());
const hubKey = () => localTaskKeys.hub(getQueryScope(), {}, "");
const mutationKey = () => localTaskKeys.mutation(getQueryScope());
const latestMutationError = () =>
  rendererQueryClient.getMutationCache().findAll({ mutationKey: mutationKey() }).at(-1)?.state.error;
const backendTag = { id: "tag-backend", key: "backend", name: "Backend", aliases: ["Backend"], color: "#EF4444" };

describe("localTaskCommands", () => {
  it("refreshes the progressing count by invalidating its query", async () => {
    const countKey = localTaskKeys.progressingCount(getQueryScope());
    rendererQueryClient.setQueryData(countKey, 3);

    await refreshProgressingLocalTaskCount();

    expect(rendererQueryClient.getQueryState(countKey)?.isInvalidated).toBe(true);
  });

  it("writes a recolored tag into the cached catalog and marks it for refetch", async () => {
    rendererQueryClient.setQueryData(tagCatalogKey(), [backendTag]);
    const coloredTag = { ...backendTag, color: "#3B82F6" };
    vi.mocked(rpc["localTask.updateTagColor"]).mockResolvedValue(coloredTag);

    await updateLocalTaskTagColor("tag-backend", "#3B82F6");

    expect(rpc["localTask.updateTagColor"]).toHaveBeenCalledWith({ id: "tag-backend", color: "#3B82F6" });
    expect(rendererQueryClient.getQueryData(tagCatalogKey())).toEqual([coloredTag]);
    expect(rendererQueryClient.getQueryState(tagCatalogKey())?.isInvalidated).toBe(true);
  });

  it("keeps the cached catalog and records the error when a color update fails", async () => {
    rendererQueryClient.setQueryData(tagCatalogKey(), [backendTag]);
    vi.mocked(rpc["localTask.updateTagColor"]).mockRejectedValue(new Error("Color update failed"));

    await expect(updateLocalTaskTagColor("tag-backend", null)).rejects.toThrow("Color update failed");

    expect(rendererQueryClient.getQueryData(tagCatalogKey())).toEqual([backendTag]);
    expect(latestMutationError()).toEqual(new Error("Color update failed"));
  });

  it("marks the tag catalog for refetch after a task mutation so new aliases resolve", async () => {
    rendererQueryClient.setQueryData(tagCatalogKey(), []);
    vi.mocked(rpc["localTask.create"]).mockResolvedValue({ ...task, tags: ["STRASSE"] });
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([task]);

    await createLocalTask({ title: "Task", tags: ["STRASSE"] });

    expect(rendererQueryClient.getQueryState(tagCatalogKey())?.isInvalidated).toBe(true);
  });

  it("loads a workspace's tasks and link history", async () => {
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([task]);
    vi.mocked(rpc["localTask.listWorkspaceLinks"]).mockResolvedValue([link]);

    const data = await rendererQueryClient.fetchQuery(localTaskQueries.workspace(getQueryScope(), "workspace-1"));

    expect(rpc["localTask.list"]).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    expect(data).toEqual({ tasks: [task], links: [link] });
  });

  it("marks only the Task Contexts a file change touched for refetch", async () => {
    const scope = getQueryScope();
    const context = { directory: "/context/task-1", files: [] };
    rendererQueryClient.setQueryData(localTaskKeys.context(scope, "task-1"), context);
    rendererQueryClient.setQueryData(localTaskKeys.context(scope, "task-2"), context);

    await refreshLocalTaskContextsForFileChanges([".my-context/task-context/task-1/notes.md", "src/index.ts"]);

    expect(rendererQueryClient.getQueryState(localTaskKeys.context(scope, "task-1"))?.isInvalidated).toBe(true);
    expect(rendererQueryClient.getQueryState(localTaskKeys.context(scope, "task-2"))?.isInvalidated).toBe(false);

    await refreshLocalTaskContextsForFileChanges(undefined);
    expect(rendererQueryClient.getQueryState(localTaskKeys.context(scope, "task-2"))?.isInvalidated).toBe(true);
  });

  it("orchestrates workspace link mutations and marks the workspace list for refetch", async () => {
    const workspaceKey = localTaskKeys.workspace(getQueryScope(), "workspace-1");
    vi.mocked(rpc["localTask.linkWorkspace"]).mockResolvedValue(link);

    rendererQueryClient.setQueryData(workspaceKey, { tasks: [], links: [] });
    await linkLocalTaskWorkspace("task-1", "workspace-1");
    expect(rendererQueryClient.getQueryState(workspaceKey)?.isInvalidated).toBe(true);

    rendererQueryClient.setQueryData(workspaceKey, { tasks: [task], links: [link] });
    await unlinkLocalTaskWorkspace("link-1");
    expect(rendererQueryClient.getQueryState(workspaceKey)?.isInvalidated).toBe(true);

    expect(rpc["localTask.linkWorkspace"]).toHaveBeenCalledWith({ taskId: "task-1", workspaceId: "workspace-1" });
    expect(rpc["localTask.unlinkWorkspace"]).toHaveBeenCalledWith({ linkId: "link-1" });
  });

  it("records a failed write as the latest shared mutation error", async () => {
    vi.mocked(rpc["localTask.update"]).mockRejectedValue("update failed");

    await expect(updateLocalTask("task-1", { status: "new" })).rejects.toBe("update failed");

    expect(latestMutationError()).toBe("update failed");
  });

  it("refreshes hub projections after creating a task", async () => {
    rendererQueryClient.setQueryData(hubKey(), { tasks: [], projectsById: {} });
    vi.mocked(rpc["localTask.create"]).mockResolvedValue(task);
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([task]);

    const created = await createLocalTask({ title: "Task" });

    expect(created).toEqual(task);
    expect(rendererQueryClient.getQueryState(hubKey())?.isInvalidated).toBe(true);
    expect(rendererQueryClient.isMutating({ mutationKey: mutationKey() })).toBe(0);
  });

  it("shows a status change in the task query and marks lists for refetch", async () => {
    const updatedTask = { ...task, status: "done" as const };
    rendererQueryClient.setQueryData(hubKey(), { tasks: [task], projectsById: {} });
    vi.mocked(rpc["localTask.update"]).mockResolvedValue(updatedTask);

    await updateLocalTaskStatus(task.id, "done");

    expect(rpc["localTask.update"]).toHaveBeenCalledWith({ id: task.id, status: "done" });
    expect(rendererQueryClient.getQueryData(localTaskKeys.task(getQueryScope(), task.id))).toEqual(updatedTask);
    expect(rendererQueryClient.getQueryState(hubKey())?.isInvalidated).toBe(true);
  });

  it("keeps mutation loading active until overlapping operations settle", async () => {
    const first = createDeferred<Task>();
    const second = createDeferred<Task>();
    vi.mocked(rpc["localTask.create"]).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([]);

    const firstMutation = createLocalTask({ title: "First" });
    const secondMutation = createLocalTask({ title: "Second" });
    second.resolve({ ...task, id: "second" });
    await secondMutation;

    expect(rendererQueryClient.isMutating({ mutationKey: mutationKey() })).toBe(1);

    first.resolve({ ...task, id: "first" });
    await firstMutation;

    expect(rendererQueryClient.isMutating({ mutationKey: mutationKey() })).toBe(0);
  });
});
