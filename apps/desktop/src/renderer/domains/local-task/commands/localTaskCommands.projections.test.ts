import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { Task, WorkspaceLink } from "@shared/contracts/generated/daemon";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localTaskWrites } from "../hooks/useLocalTaskMutations.testUtils";
import { localTaskKeys, localTaskQueries } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";

const { deleteLocalTaskTag, linkLocalTaskWorkspace, renameLocalTaskTag, unlinkLocalTaskWorkspace, updateLocalTask } =
  localTaskWrites;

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
  localTaskId: task.id,
  workspaceId: "workspace-1",
  status: "progressing",
  linkedAt: "linked",
  unlinkedAt: null,
};

function createDeferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

afterEach(() => {
  rendererQueryClient.clear();
  localTaskStore.setState(initialState, true);
  vi.clearAllMocks();
});

const hubKey = () => localTaskKeys.hub(getQueryScope(), {}, "");
const workspaceKey = () => localTaskKeys.workspace(getQueryScope(), "workspace-1");

describe("localTaskCommands projections and detail loading", () => {
  it("builds link candidates from all tasks and excludes every current link status", async () => {
    const tasks = [
      { ...task, id: "current-active", title: "Current active" },
      { ...task, id: "current-paused", title: "Current paused" },
      { ...task, id: "current-completed", title: "Current completed" },
      { ...task, id: "historical", title: "Historical only" },
      { ...task, id: "current-and-historical", title: "Current and historical" },
      { ...task, id: "never-linked", title: "Never linked" },
    ];
    vi.mocked(rpc["localTask.list"]).mockResolvedValue(tasks);
    vi.mocked(rpc["localTask.listWorkspaceLinks"]).mockResolvedValue([
      { ...link, id: "progressing", localTaskId: "current-active", status: "progressing", unlinkedAt: null },
      { ...link, id: "new", localTaskId: "current-paused", status: "new", unlinkedAt: null },
      { ...link, id: "done", localTaskId: "current-completed", status: "done", unlinkedAt: null },
      { ...link, id: "historical", localTaskId: "historical", status: "done", unlinkedAt: "unlinked" },
      {
        ...link,
        id: "older-history",
        localTaskId: "current-and-historical",
        status: "done",
        unlinkedAt: "unlinked",
      },
      {
        ...link,
        id: "new-current",
        localTaskId: "current-and-historical",
        status: "new",
        unlinkedAt: null,
      },
    ]);
    localTaskStore.setState({ hubSearchQuery: "unchanged" });

    const candidates = await rendererQueryClient.fetchQuery(
      localTaskQueries.linkCandidates(getQueryScope(), "workspace-1"),
    );

    expect(rpc["localTask.list"]).toHaveBeenCalledWith({});
    expect(localTaskStore.getState().hubSearchQuery).toBe("unchanged");
    expect(candidates.map((candidate) => candidate.id)).toEqual(["historical", "never-linked"]);
  });

  it("surfaces link-candidate loading errors without changing hub results", async () => {
    rendererQueryClient.setQueryData(hubKey(), { tasks: [task], projectsById: {} });
    vi.mocked(rpc["localTask.list"]).mockRejectedValue(new Error("candidate list unavailable"));
    vi.mocked(rpc["localTask.listWorkspaceLinks"]).mockResolvedValue([]);

    await expect(
      rendererQueryClient.fetchQuery(localTaskQueries.linkCandidates(getQueryScope(), "workspace-1")),
    ).rejects.toThrow("candidate list unavailable");

    expect(rendererQueryClient.getQueryData(hubKey())).toEqual({ tasks: [task], projectsById: {} });
  });

  it("marks cached detail projections for refetch after link and unlink mutations", async () => {
    const detailsKey = localTaskKeys.details(getQueryScope(), task.id);
    vi.mocked(rpc["localTask.linkWorkspace"]).mockResolvedValue(link);
    vi.mocked(rpc["localTask.unlinkWorkspace"]).mockResolvedValue(undefined);
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([task]);
    vi.mocked(rpc["localTask.listWorkspaceLinks"]).mockResolvedValue([link]);

    rendererQueryClient.setQueryData(detailsKey, { task, project: null, workspaces: [] });
    await linkLocalTaskWorkspace(task.id, "workspace-1");
    expect(rendererQueryClient.getQueryState(detailsKey)?.isInvalidated).toBe(true);

    rendererQueryClient.setQueryData(detailsKey, { task, project: null, workspaces: [] });
    await unlinkLocalTaskWorkspace(link.id);
    expect(rendererQueryClient.getQueryState(detailsKey)?.isInvalidated).toBe(true);
  });

  it("reconciles a merged tag across cached projections without reloading global task data", async () => {
    const canonicalTag = {
      id: "tag-canonical",
      key: "canonical",
      name: "Canonical",
      aliases: ["Canonical"],
      color: null,
    };
    vi.mocked(rpc["localTask.renameTag"]).mockResolvedValue({ tag: canonicalTag, removedTagId: "tag-merged" });
    rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(getQueryScope()), [
      { id: "tag-merged", key: "merged", name: "Merged", aliases: ["Merged"], color: null },
      canonicalTag,
    ]);
    rendererQueryClient.setQueryData(workspaceKey(), { tasks: [task], links: [link] });
    rendererQueryClient.setQueryData(hubKey(), { tasks: [task], projectsById: {} });
    rendererQueryClient.setQueryData(localTaskKeys.hubFilters(getQueryScope()), {
      tagIds: ["tag-merged", "tag-other", "tag-canonical"],
    });

    await expect(renameLocalTaskTag("tag-merged", "Canonical")).resolves.toMatchObject({ removedTagId: "tag-merged" });

    expect(rendererQueryClient.getQueryData(localTaskKeys.tagCatalog(getQueryScope()))).toEqual([canonicalTag]);
    expect(rendererQueryClient.getQueryState(localTaskKeys.hubFilters(getQueryScope()))?.isInvalidated).toBe(true);
    expect(rendererQueryClient.getQueryState(hubKey())?.isInvalidated).toBe(true);
    expect(rendererQueryClient.getQueryState(workspaceKey())?.isInvalidated).toBe(true);
    expect(rendererQueryClient.getQueryState(localTaskKeys.tagCatalog(getQueryScope()))?.isInvalidated).toBe(false);
    expect(rpc["localTask.listTagCatalog"]).not.toHaveBeenCalled();
    expect(rpc["localTask.list"]).not.toHaveBeenCalled();
    expect(rpc["localTask.search"]).not.toHaveBeenCalled();
    expect(rpc["localTask.listWorkspaceLinks"]).not.toHaveBeenCalled();
    expect(rpc["localTask.get"]).not.toHaveBeenCalled();
  });

  it("reconciles a deleted tag across cached projections without reloading global task data", async () => {
    const deletedTag = {
      id: "tag-deleted",
      key: "deleted",
      name: "Deleted",
      aliases: ["Deleted"],
      color: null,
    };
    vi.mocked(rpc["localTask.deleteTag"]).mockResolvedValue(undefined);
    rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(getQueryScope()), [deletedTag]);
    rendererQueryClient.setQueryData(workspaceKey(), { tasks: [task], links: [link] });
    rendererQueryClient.setQueryData(hubKey(), { tasks: [task], projectsById: {} });
    rendererQueryClient.setQueryData(localTaskKeys.hubFilters(getQueryScope()), {
      tagIds: ["tag-deleted", "tag-other"],
    });

    await deleteLocalTaskTag("tag-deleted");

    expect(rendererQueryClient.getQueryData(localTaskKeys.tagCatalog(getQueryScope()))).toEqual([]);
    expect(rendererQueryClient.getQueryState(localTaskKeys.hubFilters(getQueryScope()))?.isInvalidated).toBe(true);
    expect(rendererQueryClient.getQueryState(hubKey())?.isInvalidated).toBe(true);
    expect(rendererQueryClient.getQueryState(workspaceKey())?.isInvalidated).toBe(true);
    expect(rendererQueryClient.getQueryState(localTaskKeys.tagCatalog(getQueryScope()))?.isInvalidated).toBe(false);
    expect(rpc["localTask.listTagCatalog"]).not.toHaveBeenCalled();
    expect(rpc["localTask.list"]).not.toHaveBeenCalled();
    expect(rpc["localTask.search"]).not.toHaveBeenCalled();
    expect(rpc["localTask.listWorkspaceLinks"]).not.toHaveBeenCalled();
    expect(rpc["localTask.get"]).not.toHaveBeenCalled();
  });
});
