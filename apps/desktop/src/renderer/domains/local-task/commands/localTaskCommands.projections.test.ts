import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as daemon from "../daemon/localTaskDaemonClient";
import type { LocalTask, LocalTaskWorkspaceLink } from "../localTaskTypes";
import { localTaskKeys, localTaskQueries } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";
import {
  deleteLocalTaskTag,
  linkLocalTaskWorkspace,
  renameLocalTaskTag,
  unlinkLocalTaskWorkspace,
  updateLocalTask,
} from "./localTaskCommands";

vi.mock("../daemon/localTaskDaemonClient", () => ({
  localTaskClient: {
    create: vi.fn(),
    get: vi.fn(),
    getDetails: vi.fn(),
    list: vi.fn(),
    listProjection: vi.fn(),
    search: vi.fn(),
    listTags: vi.fn(),
    listTagCatalog: vi.fn(),
    updateTagColor: vi.fn(),
    createTag: vi.fn(),
    renameTag: vi.fn(),
    deleteTag: vi.fn(),
    update: vi.fn(),
    getContext: vi.fn(),
    linkWorkspace: vi.fn(),
    unlinkWorkspace: vi.fn(),
    updateLinkStatus: vi.fn(),
    listWorkspaceLinks: vi.fn(),
    listTaskLinks: vi.fn(),
  },
}));

const initialState = localTaskStore.getState();
const task: LocalTask = {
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
const link: LocalTaskWorkspaceLink = {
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
    vi.mocked(daemon.localTaskClient.list).mockResolvedValue(tasks);
    vi.mocked(daemon.localTaskClient.listWorkspaceLinks).mockResolvedValue([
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
    localTaskStore.setState({ hubFilters: { status: ["new"] }, hubSearchQuery: "unchanged" });

    const candidates = await rendererQueryClient.fetchQuery(
      localTaskQueries.linkCandidates(getQueryScope(), "workspace-1"),
    );

    expect(daemon.localTaskClient.list).toHaveBeenCalledWith();
    expect(localTaskStore.getState()).toMatchObject({ hubFilters: { status: ["new"] }, hubSearchQuery: "unchanged" });
    expect(candidates.map((candidate) => candidate.id)).toEqual(["historical", "never-linked"]);
  });

  it("surfaces link-candidate loading errors without changing hub results", async () => {
    localTaskStore.setState({ hubTasks: [task] });
    vi.mocked(daemon.localTaskClient.list).mockRejectedValue(new Error("candidate list unavailable"));
    vi.mocked(daemon.localTaskClient.listWorkspaceLinks).mockResolvedValue([]);

    await expect(
      rendererQueryClient.fetchQuery(localTaskQueries.linkCandidates(getQueryScope(), "workspace-1")),
    ).rejects.toThrow("candidate list unavailable");

    expect(localTaskStore.getState().hubTasks).toEqual([task]);
  });

  it("marks cached detail projections for refetch after link and unlink mutations", async () => {
    const detailsKey = localTaskKeys.details(getQueryScope(), task.id);
    vi.mocked(daemon.localTaskClient.linkWorkspace).mockResolvedValue(link);
    vi.mocked(daemon.localTaskClient.unlinkWorkspace).mockResolvedValue(undefined);
    vi.mocked(daemon.localTaskClient.list).mockResolvedValue([task]);
    vi.mocked(daemon.localTaskClient.listWorkspaceLinks).mockResolvedValue([link]);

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
    vi.mocked(daemon.localTaskClient.renameTag).mockResolvedValue({ tag: canonicalTag, removedTagId: "tag-merged" });
    rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(getQueryScope()), [
      { id: "tag-merged", key: "merged", name: "Merged", aliases: ["Merged"], color: null },
      canonicalTag,
    ]);
    rendererQueryClient.setQueryData(workspaceKey(), { tasks: [task], links: [link] });
    localTaskStore.setState({
      taskById: { [task.id]: { ...task, tagRefs: [{ id: "tag-merged", name: "Merged" }] } },
      hubTasks: [{ ...task, tagRefs: [{ id: "tag-merged", name: "Merged" }] }],
      hubFilters: { tagIds: ["tag-merged", "tag-other", "tag-canonical"] },
    });

    await expect(renameLocalTaskTag("tag-merged", "Canonical")).resolves.toMatchObject({ removedTagId: "tag-merged" });

    const state = localTaskStore.getState();
    expect(rendererQueryClient.getQueryData(localTaskKeys.tagCatalog(getQueryScope()))).toEqual([canonicalTag]);
    expect(state.hubFilters).toEqual({ tagIds: ["tag-merged", "tag-other", "tag-canonical"] });
    expect(rendererQueryClient.getQueryState(workspaceKey())?.isInvalidated).toBe(true);
    expect(rendererQueryClient.getQueryState(localTaskKeys.tagCatalog(getQueryScope()))?.isInvalidated).toBe(false);
    for (const cachedTask of [state.taskById[task.id], state.hubTasks[0]]) {
      expect(cachedTask?.tagRefs).toEqual([{ id: "tag-canonical", name: "Canonical" }]);
    }
    expect(daemon.localTaskClient.listTagCatalog).not.toHaveBeenCalled();
    expect(daemon.localTaskClient.list).not.toHaveBeenCalled();
    expect(daemon.localTaskClient.search).not.toHaveBeenCalled();
    expect(daemon.localTaskClient.listWorkspaceLinks).not.toHaveBeenCalled();
    expect(daemon.localTaskClient.get).not.toHaveBeenCalled();
  });

  it("reconciles a deleted tag across cached projections without reloading global task data", async () => {
    const deletedTag = {
      id: "tag-deleted",
      key: "deleted",
      name: "Deleted",
      aliases: ["Deleted"],
      color: null,
    };
    vi.mocked(daemon.localTaskClient.deleteTag).mockResolvedValue(undefined);
    rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(getQueryScope()), [deletedTag]);
    rendererQueryClient.setQueryData(workspaceKey(), { tasks: [task], links: [link] });
    localTaskStore.setState({
      taskById: { [task.id]: { ...task, tagRefs: [{ id: "tag-deleted", name: "Deleted" }] } },
      hubTasks: [{ ...task, tagRefs: [{ id: "tag-deleted", name: "Deleted" }] }],
      hubFilters: { tagIds: ["tag-deleted", "tag-other"] },
    });

    await deleteLocalTaskTag("tag-deleted");

    const state = localTaskStore.getState();
    expect(rendererQueryClient.getQueryData(localTaskKeys.tagCatalog(getQueryScope()))).toEqual([]);
    expect(state.hubFilters).toEqual({ tagIds: ["tag-deleted", "tag-other"] });
    expect(rendererQueryClient.getQueryState(workspaceKey())?.isInvalidated).toBe(true);
    expect(rendererQueryClient.getQueryState(localTaskKeys.tagCatalog(getQueryScope()))?.isInvalidated).toBe(false);
    for (const cachedTask of [state.taskById[task.id], state.hubTasks[0]]) {
      expect(cachedTask?.tagRefs).toEqual([]);
    }
    expect(daemon.localTaskClient.listTagCatalog).not.toHaveBeenCalled();
    expect(daemon.localTaskClient.list).not.toHaveBeenCalled();
    expect(daemon.localTaskClient.search).not.toHaveBeenCalled();
    expect(daemon.localTaskClient.listWorkspaceLinks).not.toHaveBeenCalled();
    expect(daemon.localTaskClient.get).not.toHaveBeenCalled();
  });
});
