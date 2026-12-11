// @vitest-environment jsdom

import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Task, WorkspaceLink } from "@yishan-io/core/daemon/generated";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetMockLocalTaskCatalogs, setMockTagCatalog } from "../../hooks/localTaskCatalogHooks.testUtils";
import { localTaskKeys } from "../../queries/localTaskQueries";
import { localTaskStore } from "../../state/localTaskStore";
import { WorkspaceTasksView } from "./WorkspaceTasksView";

/** Renders with the app's query client, the one the commands write to. */
function QueryWrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={rendererQueryClient}>{children}</QueryClientProvider>;
}

vi.mock("../../hooks/useLocalTaskCatalogs", async () => {
  return (await import("../../hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks;
});

const rpc = vi.hoisted(() => ({
  "localTask.create": vi.fn(),
  "localTask.get": vi.fn(),
  "localTask.getDetails": vi.fn(),
  "localTask.list": vi.fn(),
  "localTask.listProjection": vi.fn(),
  "localTask.search": vi.fn(),
  "localTask.listTags": vi.fn(async () => []),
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
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en-US" } }),
}));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 128,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 128 })),
  }),
}));

const initialState = localTaskStore.getState();
const historicalTask: Task = {
  id: "historical-task",
  key: "TASK-1",
  projectId: null,
  title: "Delayed historical task",
  description: "",
  status: "done",
  priority: "medium",
  createdAt: "2026-01-01T12:00:00.000Z",
  updatedAt: "2026-01-02T12:00:00.000Z",
  completedAt: "2026-01-03T12:00:00.000Z",
  externalUrl: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};

const historicalLink: WorkspaceLink = {
  id: "historical-link",
  localTaskId: historicalTask.id,
  workspaceId: "workspace-1",
  status: "done",
  linkedAt: "linked",
  unlinkedAt: null,
};

function deferredTask() {
  let resolve!: (task: Task) => void;
  const promise = new Promise<Task>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

afterEach(() => {
  rendererQueryClient.clear();
  resetMockLocalTaskCatalogs();
  cleanup();
  localTaskStore.setState(initialState, true);
  vi.clearAllMocks();
});

describe("WorkspaceTasksView detail loading", () => {
  it("issues at most one delayed detail request per task while mounted visibility and store state change", async () => {
    const delayed = deferredTask();
    vi.mocked(rpc["localTask.get"]).mockReturnValue(delayed.promise);
    vi.mocked(rpc["localTask.getDetails"]).mockResolvedValue({
      task: historicalTask,
      project: null,
      workspaces: [],
    });
    vi.mocked(rpc["localTask.getContextDetails"]).mockResolvedValue({
      directory: "/context/historical-task",
      files: [
        { name: "plan.md", path: "/context/historical-task/plan.md" },
        { name: "notes.md", path: "/context/historical-task/notes.md" },
        { name: "outcome.md", path: "/context/historical-task/outcome.md" },
      ],
    });
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([]);
    vi.mocked(rpc["localTask.listWorkspaceLinks"]).mockResolvedValue([historicalLink]);
    localTaskStore.setState({ selectedWorkspaceTaskId: historicalTask.id });

    const view = render(
      <section hidden={false}>
        <WorkspaceTasksView workspaceId="workspace-1" />
      </section>,
      { wrapper: QueryWrapper },
    );
    expect(rpc["localTask.get"]).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: /historical-task/ }));
    expect(rpc["localTask.get"]).toHaveBeenCalledTimes(1);

    act(() => {
      rendererQueryClient.setQueryData(localTaskKeys.task(getQueryScope(), "unrelated-task"), {
        ...historicalTask,
        id: "unrelated-task",
      });
    });
    view.rerender(
      <section hidden>
        <WorkspaceTasksView workspaceId="workspace-1" />
      </section>,
    );
    view.rerender(
      <section hidden={false}>
        <WorkspaceTasksView workspaceId="workspace-1" />
      </section>,
    );
    expect(rpc["localTask.get"]).toHaveBeenCalledTimes(1);
    expect(rpc["localTask.get"]).toHaveBeenCalledWith({ id: historicalTask.id });

    delayed.resolve(historicalTask);
    await waitFor(() => expect(screen.getAllByText("Delayed historical task").length).toBe(1));
    expect(rpc["localTask.get"]).toHaveBeenCalledTimes(1);
  });

  it("shows a linked task detail failure and retries the same task", async () => {
    vi.mocked(rpc["localTask.get"])
      .mockRejectedValueOnce(new Error("transient detail failure"))
      .mockResolvedValueOnce(historicalTask);
    vi.mocked(rpc["localTask.getDetails"]).mockResolvedValue({
      task: historicalTask,
      project: null,
      workspaces: [],
    });
    vi.mocked(rpc["localTask.getContextDetails"]).mockResolvedValue({
      directory: "/context/historical-task",
      files: [
        { name: "plan.md", path: "/context/historical-task/plan.md" },
        { name: "notes.md", path: "/context/historical-task/notes.md" },
        { name: "outcome.md", path: "/context/historical-task/outcome.md" },
      ],
    });
    vi.mocked(rpc["localTask.list"]).mockResolvedValue([]);
    vi.mocked(rpc["localTask.listWorkspaceLinks"]).mockResolvedValue([historicalLink]);
    localTaskStore.setState({ selectedWorkspaceTaskId: historicalTask.id });

    render(<WorkspaceTasksView workspaceId="workspace-1" />, { wrapper: QueryWrapper });
    fireEvent.click(await screen.findByRole("button", { name: /historical-task/ }));

    expect((await screen.findByRole("alert")).textContent).toContain("transient detail failure");
    fireEvent.click(screen.getByRole("button", { name: "common.actions.retry" }));

    await waitFor(() => expect(screen.getAllByText("Delayed historical task").length).toBe(1));
    expect(rpc["localTask.get"]).toHaveBeenCalledTimes(2);
    expect(rpc["localTask.get"]).toHaveBeenLastCalledWith({ id: historicalTask.id });
  });
});
