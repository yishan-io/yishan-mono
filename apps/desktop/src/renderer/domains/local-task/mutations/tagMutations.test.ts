import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { Task, WorkspaceLink } from "@yishan-io/core/daemon/generated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localTaskKeys } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";
import { deleteLocalTaskTag, renameLocalTaskTag, updateLocalTaskTagColor } from "./tagMutations";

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
  externalUrl: null,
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

afterEach(() => {
  rendererQueryClient.clear();
  localTaskStore.setState(initialState, true);
  vi.clearAllMocks();
});

const hubKey = () => localTaskKeys.hub(getQueryScope(), {}, "");
const workspaceKey = () => localTaskKeys.workspace(getQueryScope(), "workspace-1");

const tagCatalogKey = () => localTaskKeys.tagCatalog(getQueryScope());
const backendTag = { id: "tag-backend", key: "backend", name: "Backend", aliases: ["Backend"], color: "#EF4444" };

describe("tag mutations", () => {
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

    await expect(renameLocalTaskTag({ id: "tag-merged", name: "Canonical" })).resolves.toMatchObject({
      removedTagId: "tag-merged",
    });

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

  it("writes a recolored tag into the cached catalog and marks it for refetch", async () => {
    rendererQueryClient.setQueryData(tagCatalogKey(), [backendTag]);
    const coloredTag = { ...backendTag, color: "#3B82F6" };
    vi.mocked(rpc["localTask.updateTagColor"]).mockResolvedValue(coloredTag);

    await updateLocalTaskTagColor({ id: "tag-backend", color: "#3B82F6" });

    expect(rpc["localTask.updateTagColor"]).toHaveBeenCalledWith({ id: "tag-backend", color: "#3B82F6" });
    expect(rendererQueryClient.getQueryData(tagCatalogKey())).toEqual([coloredTag]);
    expect(rendererQueryClient.getQueryState(tagCatalogKey())?.isInvalidated).toBe(true);
  });

  it("keeps the cached catalog when a color update fails", async () => {
    rendererQueryClient.setQueryData(tagCatalogKey(), [backendTag]);
    vi.mocked(rpc["localTask.updateTagColor"]).mockRejectedValue(new Error("Color update failed"));

    await expect(updateLocalTaskTagColor({ id: "tag-backend", color: null })).rejects.toThrow("Color update failed");

    expect(rendererQueryClient.getQueryData(tagCatalogKey())).toEqual([backendTag]);
  });
});
