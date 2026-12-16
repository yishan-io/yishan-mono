import type { Task, WorkspaceLink } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@shared/ids/generateId", () => ({ generateId: () => "generated-task-id" }));

import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { localTaskKeys } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";
import { createLocalTask, linkLocalTaskWorkspace, unlinkLocalTaskWorkspace, updateLocalTask } from "./taskMutations";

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

describe("task mutations", () => {
  it("marks the tag catalog for refetch after a task mutation so new aliases resolve", async () => {
    rendererQueryClient.setQueryData(tagCatalogKey(), []);
    vi.mocked(rpc["localTask.create"]).mockResolvedValue({ ...task, tags: ["STRASSE"] });
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([task]);

    await createLocalTask({ title: "Task", tags: ["STRASSE"] });

    expect(rendererQueryClient.getQueryState(tagCatalogKey())?.isInvalidated).toBe(true);
  });

  it("orchestrates workspace link mutations and marks the workspace list for refetch", async () => {
    const workspaceKey = localTaskKeys.workspace(getQueryScope(), "workspace-1");
    vi.mocked(rpc["localTask.linkWorkspace"]).mockResolvedValue(link);

    rendererQueryClient.setQueryData(workspaceKey, { tasks: [], links: [] });
    await linkLocalTaskWorkspace({ taskId: "task-1", workspaceId: "workspace-1" });
    expect(rendererQueryClient.getQueryState(workspaceKey)?.isInvalidated).toBe(true);

    rendererQueryClient.setQueryData(workspaceKey, { tasks: [task], links: [link] });
    await unlinkLocalTaskWorkspace("link-1");
    expect(rendererQueryClient.getQueryState(workspaceKey)?.isInvalidated).toBe(true);

    expect(rpc["localTask.linkWorkspace"]).toHaveBeenCalledWith({ taskId: "task-1", workspaceId: "workspace-1" });
    expect(rpc["localTask.unlinkWorkspace"]).toHaveBeenCalledWith({ linkId: "link-1" });
  });

  it("refreshes hub projections after creating a task", async () => {
    rendererQueryClient.setQueryData(hubKey(), { tasks: [], projectsById: {} });
    vi.mocked(rpc["localTask.create"]).mockResolvedValue(task);
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([task]);

    const created = await createLocalTask({ title: "Task" });

    expect(created).toEqual(task);
    expect(rendererQueryClient.getQueryState(hubKey())?.isInvalidated).toBe(true);
  });

  it("shows a status change in the task query and marks lists for refetch", async () => {
    const updatedTask = { ...task, status: "done" as const };
    rendererQueryClient.setQueryData(hubKey(), { tasks: [task], projectsById: {} });
    vi.mocked(rpc["localTask.update"]).mockResolvedValue(updatedTask);

    await updateLocalTask({ taskId: task.id, input: { status: "done" } });

    expect(rpc["localTask.update"]).toHaveBeenCalledWith({ id: task.id, status: "done" });
    expect(rendererQueryClient.getQueryData(localTaskKeys.task(getQueryScope(), task.id))).toEqual(updatedTask);
    expect(rendererQueryClient.getQueryState(hubKey())?.isInvalidated).toBe(true);
  });

  it("marks cached detail projections for refetch after link and unlink mutations", async () => {
    const detailsKey = localTaskKeys.details(getQueryScope(), task.id);
    vi.mocked(rpc["localTask.linkWorkspace"]).mockResolvedValue(link);
    vi.mocked(rpc["localTask.unlinkWorkspace"]).mockResolvedValue(undefined);
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([task]);
    vi.mocked(rpc["localTask.listWorkspaceLinks"]).mockResolvedValue([link]);

    rendererQueryClient.setQueryData(detailsKey, { task, project: null, workspaces: [] });
    await linkLocalTaskWorkspace({ taskId: task.id, workspaceId: "workspace-1" });
    expect(rendererQueryClient.getQueryState(detailsKey)?.isInvalidated).toBe(true);

    rendererQueryClient.setQueryData(detailsKey, { task, project: null, workspaces: [] });
    await unlinkLocalTaskWorkspace(link.id);
    expect(rendererQueryClient.getQueryState(detailsKey)?.isInvalidated).toBe(true);
  });
});
