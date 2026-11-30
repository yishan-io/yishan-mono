// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import * as daemon from "../daemon/localTaskDaemonClient";
import type { LocalTask, LocalTaskWorkspaceLink } from "../localTaskTypes";

vi.mock("@shared/ids/generateId", () => ({ generateId: () => "generated-task-id" }));
import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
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
vi.mock("../daemon/localTaskDaemonClient", () => ({
  localTaskClient: {
    create: vi.fn(),
    get: vi.fn(),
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
    vi.mocked(daemon.localTaskClient.create).mockResolvedValue(task);
    vi.mocked(daemon.localTaskClient.linkWorkspace).mockResolvedValue(link);
    vi.mocked(daemon.localTaskClient.list).mockResolvedValue([task]);
    vi.mocked(daemon.localTaskClient.listWorkspaceLinks).mockResolvedValue([link]);
    rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(getQueryScope()), []);

    const result = await createAndLinkLocalTask({ title: "Task" }, "workspace-1");

    expect(result).toEqual({ status: "linked", task });

    expect(daemon.localTaskClient.create).toHaveBeenCalledWith({ id: "generated-task-id", title: "Task" });
    expect(daemon.localTaskClient.linkWorkspace).toHaveBeenCalledWith("task-1", "workspace-1");
    expect(rendererQueryClient.getQueryState(localTaskKeys.tagCatalog(getQueryScope()))?.isInvalidated).toBe(true);
  });

  it("retains the created task when linking fails", async () => {
    vi.mocked(daemon.localTaskClient.create).mockResolvedValue(task);
    vi.mocked(daemon.localTaskClient.linkWorkspace).mockRejectedValue(new Error("link failed"));
    rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(getQueryScope()), []);

    const result = await createAndLinkLocalTask({ title: "Task" }, "workspace-1");

    expect(result).toEqual({ status: "created", task, linkError: "link failed" });
    expect(rendererQueryClient.getQueryData(localTaskKeys.task(getQueryScope(), task.id))).toEqual(task);
    const latestWrite = rendererQueryClient
      .getMutationCache()
      .findAll({ mutationKey: localTaskKeys.mutation(getQueryScope()) })
      .at(-1);
    expect(latestWrite?.state.error).toEqual(new Error("link failed"));
    expect(daemon.localTaskClient.create).toHaveBeenCalledTimes(1);
    expect(rendererQueryClient.getQueryState(localTaskKeys.tagCatalog(getQueryScope()))?.isInvalidated).toBe(true);
  });
});
