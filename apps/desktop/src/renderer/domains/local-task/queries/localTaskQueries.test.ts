import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { Task, WorkspaceLink } from "@yishan-io/core/daemon/generated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localTaskStore } from "../state/localTaskStore";
import { localTaskKeys, localTaskQueries } from "./localTaskQueries";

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

describe("localTaskQueries", () => {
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

  it("loads a workspace's tasks and link history", async () => {
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([task]);
    vi.mocked(rpc["localTask.listWorkspaceLinks"]).mockResolvedValue([link]);

    const data = await rendererQueryClient.fetchQuery(localTaskQueries.workspace(getQueryScope(), "workspace-1"));

    expect(rpc["localTask.list"]).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    expect(data).toEqual({ tasks: [task], links: [link] });
  });
});
