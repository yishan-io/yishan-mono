// @vitest-environment jsdom

import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as daemon from "../../daemon/localTaskDaemonClient";
import { resetMockLocalTaskCatalogs, setMockTagCatalog } from "../../hooks/localTaskCatalogHooks.testUtils";
import type { LocalTask, LocalTaskWorkspaceLink } from "../../localTaskTypes";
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
vi.mock("../../daemon/localTaskDaemonClient", () => ({
  localTaskClient: {
    create: vi.fn(),
    get: vi.fn(),
    getDetails: vi.fn(),
    list: vi.fn(),
    listTags: vi.fn(async () => []),
    search: vi.fn(),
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
const historicalTask: LocalTask = {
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
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};
const historicalLink: LocalTaskWorkspaceLink = {
  id: "historical-link",
  localTaskId: historicalTask.id,
  workspaceId: "workspace-1",
  status: "done",
  linkedAt: "linked",
  unlinkedAt: null,
};

function deferredTask() {
  let resolve!: (task: LocalTask) => void;
  const promise = new Promise<LocalTask>((resolvePromise) => {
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
    vi.mocked(daemon.localTaskClient.get).mockReturnValue(delayed.promise);
    vi.mocked(daemon.localTaskClient.getDetails).mockResolvedValue({
      task: historicalTask,
      project: null,
      workspaces: [],
    });
    vi.mocked(daemon.localTaskClient.getContext).mockResolvedValue({
      directory: "/context/historical-task",
      files: [
        { name: "plan.md", path: "/context/historical-task/plan.md" },
        { name: "notes.md", path: "/context/historical-task/notes.md" },
        { name: "outcome.md", path: "/context/historical-task/outcome.md" },
      ],
    });
    vi.mocked(daemon.localTaskClient.list).mockResolvedValue([]);
    vi.mocked(daemon.localTaskClient.listWorkspaceLinks).mockResolvedValue([historicalLink]);
    localTaskStore.setState({ selectedWorkspaceTaskId: historicalTask.id });

    const view = render(
      <section hidden={false}>
        <WorkspaceTasksView workspaceId="workspace-1" />
      </section>,
      { wrapper: QueryWrapper },
    );
    expect(daemon.localTaskClient.get).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: /historical-task/ }));
    expect(daemon.localTaskClient.get).toHaveBeenCalledTimes(1);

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
    expect(daemon.localTaskClient.get).toHaveBeenCalledTimes(1);
    expect(daemon.localTaskClient.get).toHaveBeenCalledWith(historicalTask.id);

    delayed.resolve(historicalTask);
    await waitFor(() => expect(screen.getAllByText("Delayed historical task").length).toBe(1));
    expect(daemon.localTaskClient.get).toHaveBeenCalledTimes(1);
  });
  it("shows a linked task detail failure and retries the same task", async () => {
    vi.mocked(daemon.localTaskClient.get)
      .mockRejectedValueOnce(new Error("transient detail failure"))
      .mockResolvedValueOnce(historicalTask);
    vi.mocked(daemon.localTaskClient.getDetails).mockResolvedValue({
      task: historicalTask,
      project: null,
      workspaces: [],
    });
    vi.mocked(daemon.localTaskClient.getContext).mockResolvedValue({
      directory: "/context/historical-task",
      files: [
        { name: "plan.md", path: "/context/historical-task/plan.md" },
        { name: "notes.md", path: "/context/historical-task/notes.md" },
        { name: "outcome.md", path: "/context/historical-task/outcome.md" },
      ],
    });
    vi.mocked(daemon.localTaskClient.list).mockResolvedValue([]);
    vi.mocked(daemon.localTaskClient.listWorkspaceLinks).mockResolvedValue([historicalLink]);
    localTaskStore.setState({ selectedWorkspaceTaskId: historicalTask.id });

    render(<WorkspaceTasksView workspaceId="workspace-1" />, { wrapper: QueryWrapper });
    fireEvent.click(await screen.findByRole("button", { name: /historical-task/ }));

    expect((await screen.findByRole("alert")).textContent).toContain("transient detail failure");
    fireEvent.click(screen.getByRole("button", { name: "localTask.actions.retry" }));

    await waitFor(() => expect(screen.getAllByText("Delayed historical task").length).toBe(1));
    expect(daemon.localTaskClient.get).toHaveBeenCalledTimes(2);
    expect(daemon.localTaskClient.get).toHaveBeenLastCalledWith(historicalTask.id);
  });
});
