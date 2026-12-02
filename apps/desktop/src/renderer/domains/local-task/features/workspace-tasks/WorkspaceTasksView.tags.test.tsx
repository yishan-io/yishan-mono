// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetMockLocalTaskCatalogs, setMockTagCatalog } from "../../hooks/localTaskCatalogHooks.testUtils";
import {
  resetMockLocalTaskDetails,
  setMockTaskById,
  setMockTaskContextLoadStateMap,
  setMockTaskContextMap,
} from "../../hooks/localTaskDetailHooks.testUtils";
import { resetMockTaskHub, setMockMutationLoading } from "../../hooks/taskHubHooks.testUtils";
import {
  refetchLinkCandidatesMock,
  refetchWorkspaceTasksMock,
  resetMockWorkspaceLocalTasks,
  setMockLinkCandidateError,
  setMockLinkCandidateLoadState,
  setMockLinkCandidateTasks,
  setMockWorkspaceLinks,
  setMockWorkspaceLoadState,
  setMockWorkspaceTasks,
} from "../../hooks/workspaceLocalTaskHooks.testUtils";
import { localTaskStore } from "../../state/localTaskStore";
import { WorkspaceTasksView } from "./WorkspaceTasksView";

const commands = vi.hoisted(() => ({
  createLocalTaskTag: vi.fn(async (name: string) => ({
    id: `tag-${name}`,
    key: name,
    name,
    aliases: [name],
    color: null,
  })),
  refreshLocalTaskContext: vi.fn(async () => undefined),
  navigateToLocalTaskProject: vi.fn(),
  linkLocalTaskWorkspace: vi.fn(),
  createAndLinkLocalTask: vi.fn(),
  openLocalTaskContextInFileTree: vi.fn(),
  openLocalTaskContextFile: vi.fn(),
  selectWorkspaceLocalTask: vi.fn(),
  unlinkLocalTaskWorkspace: vi.fn(),
  updateLocalTask: vi.fn(async () => undefined),
  updateLocalTaskTagColor: vi.fn(async () => undefined),
  updateLocalTaskLinkStatus: vi.fn(async () => undefined),
}));
vi.mock("../../hooks/useLocalTaskMutationState", async () => {
  return (await import("../../hooks/taskHubHooks.testUtils")).mockLocalTaskMutationStateHooks;
});
vi.mock("../../hooks/useTaskHub", async () => {
  return (await import("../../hooks/taskHubHooks.testUtils")).mockTaskHubHooks;
});
vi.mock("../../hooks/useWorkspaceLocalTasks", async () => {
  return (await import("../../hooks/workspaceLocalTaskHooks.testUtils")).mockWorkspaceLocalTaskHooks;
});
vi.mock("../../hooks/useLocalTaskDetail", async () => {
  return (await import("../../hooks/localTaskDetailHooks.testUtils")).mockLocalTaskDetailHooks;
});
vi.mock("../../hooks/useLocalTaskCatalogs", async () => {
  return (await import("../../hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks;
});
vi.mock("../../commands/localTaskCommands", () => commands);
vi.mock("../../hooks/useLocalTaskMutations", async () =>
  (await import("../../hooks/mutationHooksMock.testUtils")).mutationHooksFrom(commands),
);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { title?: string; taskId?: string; error?: string }) =>
      values ? `${key} ${values.title ?? ""} ${values.taskId ?? ""} ${values.error ?? ""}` : key,
    i18n: { language: "en-US" },
  }),
}));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 128,
    getVirtualItems: () =>
      Array.from({ length: Math.min(count, 8) }, (_, index) => ({ index, key: index, start: index * 128, size: 128 })),
    scrollToIndex: vi.fn(),
  }),
}));

const primaryTask = {
  id: "task-primary",
  key: "TASK-1",
  projectId: null,
  title: "Primary task",
  description: "Primary details",
  status: "progressing" as const,
  priority: "high" as const,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  completedAt: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};

const relatedTask = {
  ...primaryTask,
  id: "task-related",
  title: "Related task",
  description: "Related details",
  priority: "medium" as const,
};

const primaryLink = {
  id: "link-primary",
  localTaskId: primaryTask.id,
  workspaceId: "workspace-1",
  status: "progressing" as const,
  linkedAt: "2026-01-01",
  unlinkedAt: null,
};

const relatedLink = {
  id: "link-related",
  localTaskId: relatedTask.id,
  workspaceId: "workspace-1",
  status: "progressing" as const,
  linkedAt: "2026-01-01",
  unlinkedAt: null,
};

const initialState = localTaskStore.getState();

describe("WorkspaceTasksView tags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMockTaskContextLoadStateMap({ [primaryTask.id]: "loaded" });
    setMockTaskContextMap({
      [primaryTask.id]: {
        directory: "/contexts/task-primary",
        files: [
          { name: "plan.md", path: "/contexts/task-primary/plan.md" },
          { name: "notes.md", path: "/contexts/task-primary/notes.md" },
          { name: "outcome.md", path: "/contexts/task-primary/outcome.md" },
        ],
      },
    });
    setMockWorkspaceLoadState("loaded");
    setMockWorkspaceTasks([primaryTask, relatedTask]);
    setMockWorkspaceLinks([primaryLink, relatedLink]);
    setMockLinkCandidateTasks([]);
    setMockLinkCandidateLoadState("loaded");
    setMockLinkCandidateError(null);
    setMockTaskById({ [primaryTask.id]: primaryTask, [relatedTask.id]: relatedTask });
    localTaskStore.setState({
      ...initialState,
      selectedWorkspaceTaskId: primaryTask.id,
    });
  });

  afterEach(() => {
    resetMockTaskHub();
    resetMockWorkspaceLocalTasks();
    resetMockLocalTaskDetails();
    resetMockLocalTaskCatalogs();
    cleanup();
    localTaskStore.setState(initialState, true);
  });

  it("keeps the current detail mounted while workspace tasks refresh", () => {
    render(<WorkspaceTasksView workspaceId="workspace-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Primary task/ }));

    setMockWorkspaceLoadState("loading");

    expect(screen.getByText("Primary details")).toBeTruthy();
  });

  it("closes the detail tag selector when clicking outside it", () => {
    render(<WorkspaceTasksView workspaceId="workspace-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Primary task/ }));
    fireEvent.click(screen.getByRole("button", { name: "localTask.tags.add" }));
    expect(screen.getByRole("listbox")).toBeTruthy();

    const backdrop = document.querySelector(".MuiBackdrop-root");
    expect(backdrop).toBeTruthy();
    fireEvent.click(backdrop as Element);

    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("removes a detail tag through its selector and disables selector changes during mutations", async () => {
    const taggedTask = { ...primaryTask, tagRefs: [{ id: "tag-backend", name: "backend" }] };
    setMockTagCatalog([{ id: "tag-backend", key: "backend", name: "backend", aliases: ["backend"], color: null }]);
    setMockWorkspaceTasks([taggedTask, relatedTask]);
    setMockTaskById({ [taggedTask.id]: taggedTask, [relatedTask.id]: relatedTask });
    render(<WorkspaceTasksView workspaceId="workspace-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Primary task/ }));
    const metadata = screen.getByTestId("local-task-details-sidebar");
    expect(metadata.contains(screen.getByTestId("local-task-status-icon"))).toBe(false);
    const detailTag = screen.getByText("backend");
    expect(metadata.contains(detailTag)).toBe(false);
    const description = screen.getByText("Primary details");
    expect(detailTag.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("localTask.fields.tags")).toBeNull();
    // Open the tag selector popover by clicking the add button.
    fireEvent.click(screen.getByRole("button", { name: "localTask.tags.add" }));
    // LocalTaskTagSelector renders a listbox; click the "backend" option to deselect it.
    fireEvent.click(await screen.findByRole("option", { name: "backend" }));
    expect(screen.getByRole("listbox")).toBeTruthy();

    await waitFor(() => expect(commands.updateLocalTask).toHaveBeenCalledWith("task-primary", { tagIds: [] }));

    setMockMutationLoading(true);
    expect(
      (screen.getByRole("button", { name: "localTask.tags.add", hidden: true }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(commands.updateLocalTask).toHaveBeenCalledTimes(1);
  });

  it("propagates catalog color tokens to workspace rows and detail editor chips", () => {
    const taggedTask = { ...primaryTask, tagRefs: [{ id: "tag-backend", name: "backend" }] };
    setMockTagCatalog([{ id: "tag-backend", key: "backend", name: "backend", aliases: ["backend"], color: "#14B8A6" }]);
    setMockWorkspaceTasks([taggedTask, relatedTask]);
    setMockTaskById({ [taggedTask.id]: taggedTask, [relatedTask.id]: relatedTask });
    render(<WorkspaceTasksView workspaceId="workspace-1" />);

    const rowChip = screen.getByText("backend").closest(".MuiChip-root");
    expect(rowChip?.querySelector("[data-tag-chip-dot]")).toBeTruthy();
    expect(rowChip?.querySelector(".MuiChip-icon")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Primary task/ }));
    const detailChip = screen.getByText("backend").closest(".MuiChip-root");
    expect(detailChip?.querySelector("[data-tag-chip-dot]")).toBeTruthy();
    expect(detailChip?.querySelector(".MuiChip-icon")).toBeNull();
  });

  it("shows every workspace row tag without an overflow count", () => {
    const longTag = "first".repeat(6);
    const taggedTask = {
      ...primaryTask,
      tagRefs: [
        { id: "tag-long", name: longTag },
        { id: "tag-second", name: "second" },
        { id: "tag-third", name: "third" },
      ],
    };
    setMockWorkspaceTasks([taggedTask, relatedTask]);
    setMockTaskById({ [taggedTask.id]: taggedTask, [relatedTask.id]: relatedTask });
    render(<WorkspaceTasksView workspaceId="workspace-1" />);

    const firstTagChip = screen.getByText(longTag).closest(".MuiChip-root");
    expect(getComputedStyle(firstTagChip as Element).minHeight).toBe("18px");
    expect(getComputedStyle(firstTagChip as Element).maxWidth).not.toBe("88px");
    expect(firstTagChip?.querySelector("[data-tag-chip-dot]")).toBeTruthy();
    expect(screen.getByText("second")).toBeTruthy();
    expect(screen.getByText("third")).toBeTruthy();
    expect(screen.queryByText("+1")).toBeNull();
  });
});
