// @vitest-environment jsdom

import type { Task } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetMockTaskHub, setMockMutationLoading } from "../../hooks/taskHubHooks.testUtils";
import { LocalTaskList } from "./LocalTaskList";

const writes = vi.hoisted(() => ({ updateLocalTaskStatus: vi.fn() }));
vi.mock("../../hooks/useLocalTaskMutations", async () =>
  (await import("../../hooks/mutationHooksMock.testUtils")).mutationHooksFrom(writes),
);
vi.mock("../../hooks/useLocalTaskMutationState", async () => {
  return (await import("../../hooks/taskHubHooks.testUtils")).mockLocalTaskMutationStateHooks;
});
vi.mock("../../hooks/useLocalTaskCatalogs", async () => {
  return (await import("../../hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks;
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string }) => (options?.title ? `${key}: ${options.title}` : key),
  }),
}));

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 44,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 44 })),
  }),
}));

const taskKey = "TASK-1";

const task: Task = {
  id: "task-1",
  key: taskKey,
  projectId: null,
  title: "Align Local Task columns",
  description: "",
  status: "progressing",
  priority: "high",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  completedAt: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};

describe("LocalTaskList", () => {
  afterEach(() => {
    cleanup();
    resetMockTaskHub();
  });

  it("shows a folder project's name but omits its workspace action while retaining regular project actions", () => {
    const folderTask = { ...task, id: "folder-task", projectId: "folder-1", title: "Review folder task" };
    const projectTask = { ...task, id: "project-task", projectId: "project-1", title: "Review project task" };

    render(
      <LocalTaskList
        tasks={[folderTask, projectTask]}
        onSelect={vi.fn()}
        projectDisplayById={{
          "folder-1": { name: "My Folder", icon: "folder", color: "warning.main" },
          "project-1": { name: "Project One", icon: "rocket", color: "primary.main" },
        }}
        folderProjectIds={new Set(["folder-1"])}
        unavailableTaskIds={new Set()}
        creatingTaskIds={new Set()}
        onCreateWorkspace={vi.fn()}
      />,
    );

    expect(screen.getByText("My Folder")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "localTask.actions.startWorkspaceForTask: Review folder task" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "localTask.actions.startWorkspaceForTask: Review project task" }),
    ).toBeTruthy();
  });

  it("renders compact Priority, Key, Status, and Title cells without a table header", () => {
    const onSelect = vi.fn();
    render(
      <LocalTaskList
        tasks={[task]}
        onSelect={onSelect}
        projectDisplayById={{}}
        folderProjectIds={new Set()}
        unavailableTaskIds={new Set()}
        creatingTaskIds={new Set()}
        onCreateWorkspace={vi.fn()}
      />,
    );

    expect(screen.getByRole("table", { name: "localTask.title" })).toBeTruthy();
    expect(screen.queryByRole("columnheader")).toBeNull();

    const taskButton = screen.getByRole("button", { name: task.title });
    const priority = screen.getByLabelText("localTask.fields.priority: localTask.priority.high");
    const key = screen.getByText(taskKey);
    const status = screen.getByLabelText("localTask.status.progressing");
    const title = screen.getByText(task.title);

    expect(priority.compareDocumentPosition(key) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(key.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(status.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(taskButton.closest("tr")).toBeTruthy();

    fireEvent.click(priority);
    expect(onSelect).toHaveBeenCalledWith(task.id);

    onSelect.mockClear();
    fireEvent.click(taskButton);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(task.id);
  });

  it("disables status changes while another task mutation is pending", () => {
    setMockMutationLoading(true);
    render(
      <LocalTaskList
        tasks={[task]}
        onSelect={vi.fn()}
        projectDisplayById={{}}
        folderProjectIds={new Set()}
        unavailableTaskIds={new Set()}
        creatingTaskIds={new Set()}
        onCreateWorkspace={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "localTask.status.progressing" }).getAttribute("disabled"),
    ).not.toBeNull();
  });

  it("opens a status menu and updates the task without selecting its row", () => {
    const onSelect = vi.fn();
    render(
      <LocalTaskList
        tasks={[task]}
        onSelect={onSelect}
        projectDisplayById={{}}
        folderProjectIds={new Set()}
        unavailableTaskIds={new Set()}
        creatingTaskIds={new Set()}
        onCreateWorkspace={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "localTask.status.progressing" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "localTask.status.done" }));

    expect(writes.updateLocalTaskStatus).toHaveBeenCalledExactlyOnceWith(task.id, "done");
    expect(onSelect).not.toHaveBeenCalled();
  });
});
