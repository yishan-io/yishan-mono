// @vitest-environment jsdom

import type { Task, WorkspaceLink } from "@shared/contracts/generated/daemon";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@shared/ids/generateId", () => ({ generateId: () => "generated-task-id" }));
import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { type ReactNode, createElement } from "react";
import type { CreateLocalTaskInput } from "../localTaskTypes";
import { localTaskKeys } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";
import { useCreateAndLinkLocalTask } from "./useLocalTaskMutations";

function createAndLinkLocalTask(input: CreateLocalTaskInput, workspaceId: string) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: rendererQueryClient }, children);
  const { result } = renderHook(() => useCreateAndLinkLocalTask(), { wrapper });
  return result.current(input, workspaceId);
}

const workspaceMocks = vi.hoisted(() => ({ selectFolderInFileTree: vi.fn() }));
vi.mock("@renderer/domains/workspace", () => workspaceMocks);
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

const initialState = localTaskStore.getState();

afterEach(() => {
  rendererQueryClient.clear();
  localTaskStore.setState(initialState, true);
  vi.clearAllMocks();
});

describe("Local Task workspace creation and document commands", () => {
  it("creates and links a workspace task", async () => {
    vi.mocked(rpc["localTask.create"]).mockResolvedValue(task);
    vi.mocked(rpc["localTask.linkWorkspace"]).mockResolvedValue(link);
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([task]);
    vi.mocked(rpc["localTask.listWorkspaceLinks"]).mockResolvedValue([link]);
    rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(getQueryScope()), []);

    const result = await createAndLinkLocalTask({ title: "Task" }, "workspace-1");

    expect(result).toEqual({ status: "linked", task });

    expect(rpc["localTask.create"]).toHaveBeenCalledWith({ id: "generated-task-id", title: "Task" });
    expect(rpc["localTask.linkWorkspace"]).toHaveBeenCalledWith({ taskId: "task-1", workspaceId: "workspace-1" });
    expect(rendererQueryClient.getQueryState(localTaskKeys.tagCatalog(getQueryScope()))?.isInvalidated).toBe(true);
  });

  it("retains the created task when linking fails", async () => {
    vi.mocked(rpc["localTask.create"]).mockResolvedValue(task);
    vi.mocked(rpc["localTask.linkWorkspace"]).mockRejectedValue(new Error("link failed"));
    rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(getQueryScope()), []);

    const result = await createAndLinkLocalTask({ title: "Task" }, "workspace-1");

    expect(result).toEqual({ status: "created", task, linkError: "link failed" });
    expect(rendererQueryClient.getQueryData(localTaskKeys.task(getQueryScope(), task.id))).toEqual(task);
    const latestWrite = rendererQueryClient
      .getMutationCache()
      .findAll({ mutationKey: localTaskKeys.mutation(getQueryScope()) })
      .at(-1);
    expect(latestWrite?.state.error).toEqual(new Error("link failed"));
    expect(rpc["localTask.create"]).toHaveBeenCalledTimes(1);
    expect(rendererQueryClient.getQueryState(localTaskKeys.tagCatalog(getQueryScope()))?.isInvalidated).toBe(true);
  });
});
