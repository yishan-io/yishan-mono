// @vitest-environment jsdom

import { getProjects } from "@renderer/domains/workspace/state/projectLookups";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { toastStore } from "@renderer/toast/toastStore";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetMockLocalTaskCatalogs, setMockTagCatalog } from "../../hooks/localTaskCatalogHooks.testUtils";
import {
  resetMockLocalTaskDetails,
  setMockTaskDetailsLoadStateMap,
  setMockTaskDetailsMap,
} from "../../hooks/localTaskDetailHooks.testUtils";
import {
  resetMockTaskHub,
  setMockHubError,
  setMockHubLoadState,
  setMockHubProjectDisplayById,
  setMockHubTasks,
} from "../../hooks/taskHubHooks.testUtils";
import { resetMockWorkspaceLocalTasks } from "../../hooks/workspaceLocalTaskHooks.testUtils";
import { localTaskStore } from "../../state/localTaskStore";
import { TaskHubView, resolveTaskHubProjectDisplays } from "./TaskHubView";

const projectMocks = vi.hoisted(() => ({
  projects: Array.from({ length: 100 }, (_, index) => ({
    id: `project-${index + 1}`,
    name: index === 0 ? "Renderer Project" : `Renderer Project ${index + 1}`,
    icon: "bug",
    color: "error.main",
    sourceType: "git",
    repoKey: "renderer-project",
    workspaces: [{ kind: "primary", localPath: "/projects/renderer-project" }],
  })),
}));

const commands = vi.hoisted(() => ({
  createLocalTaskTag: vi.fn(),
  refreshLocalTaskContext: vi.fn(async () => undefined),
  navigateToLocalTaskProject: vi.fn(),
  openLocalTaskContextInFileTree: vi.fn(),
  setLocalTaskHubFilters: vi.fn(async () => undefined),
  updateLocalTask: vi.fn(async () => undefined),
  updateLocalTaskTagColor: vi.fn(async () => undefined),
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
const workspaceCommands = vi.hoisted(() => ({
  createWorkspaceForLocalTask: vi.fn((): Promise<string> => Promise.resolve("workspace-1")),
}));
vi.mock("../../commands/localTaskWorkspaceCommands", () => workspaceCommands);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { field?: string; page?: number; title?: string; taskId?: string }) =>
      options?.page
        ? `${key} ${options.page}`
        : options?.field
          ? `${key} ${options.field}`
          : options?.title
            ? `${key}: ${options.title}`
            : options?.taskId
              ? `${key}: ${options.taskId}`
              : key,
    i18n: { language: "en-US" },
  }),
}));
vi.mock("@renderer/ui/project/projectIcons", () => ({
  renderProjectIcon: (iconId: string | undefined) => `project-icon-${iconId}`,
}));
vi.mock("@renderer/domains/workspace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/workspace")>()),
  projectStore: (
    selector: (state: { projects: Array<{ id: string; name: string; icon: string; color: string }> }) => unknown,
  ) => selector({ projects: projectMocks.projects }),
  useProjects: () => projectMocks.projects,
  supportsGitFeatures: (sourceType?: string) => sourceType !== "unknown",
}));
vi.mock("../tags/TagsEditor", () => ({
  TagsEditor: () => null,
}));
vi.mock("../task-create/CreateTaskDialog", () => ({
  CreateTaskDialog: ({ open }: { open: boolean }) => (open ? <div data-testid="create-local-task-dialog" /> : null),
}));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 88,
    getVirtualItems: () =>
      Array.from({ length: Math.min(count, 8) }, (_, index) => ({ index, key: index, start: index * 88, size: 88 })),
  }),
}));

const task = {
  id: "task-1",
  key: "TASK-1",
  projectId: "project-1",
  title: "Ship Task Hub",
  description: "Desktop UX",
  status: "progressing" as const,
  priority: "high" as const,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  completedAt: null,
  hasActiveWorkspace: false,
  tags: [],
  tagRefs: [],
};

const initialState = localTaskStore.getState();
const defaultProjects = projectMocks.projects;
describe("resolveTaskHubProjectDisplays", () => {
  it("maps folder workspaces by their synthetic project ID without changing daemon project displays", () => {
    const resolvedDisplays = resolveTaskHubProjectDisplays(
      { "project-1": { id: "project-1", name: "Daemon Project", icon: "rocket", color: "primary.main" } },
      [],
      [
        buildWorkspace({
          id: "folder-workspace-1",
          projectId: "",
          name: "My Folder",
          sourceBranch: "",
          branch: "",
          kind: "folder",
        }),
      ],
    );

    expect(resolvedDisplays.projectDisplayById).toEqual({
      "folder-workspace-1": {
        id: "folder-workspace-1",
        name: "My Folder",
        icon: "folder",
        color: "text.secondary",
      },
      "project-1": { id: "project-1", name: "Daemon Project", icon: "rocket", color: "primary.main" },
    });
    expect(resolvedDisplays.folderProjectIds).toEqual(new Set(["folder-workspace-1"]));
  });
});
describe("TaskHubView folder projects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projectMocks.projects = defaultProjects;
    setMockTaskDetailsMap({
      [task.id]: {
        task,
        project: { id: "project-1", name: "Project One", icon: "rocket", color: "#3B82F6" },
        workspaces: [],
      },
    });
    setMockTaskDetailsLoadStateMap({ [task.id]: "loaded" });
    setMockHubTasks([task]);
    setMockHubLoadState("loaded");
    setMockHubError(null);
    setMockHubProjectDisplayById({
      "project-1": { id: "project-1", name: "Daemon Project", icon: "rocket", color: "#3B82F6" },
    });
    localTaskStore.setState({
      ...initialState,
    });
  });

  afterEach(() => {
    resetMockWorkspaceLocalTasks();
    resetMockTaskHub();
    resetMockLocalTaskDetails();
    resetMockLocalTaskCatalogs();
    cleanup();
    localTaskStore.setState(initialState, true);
    seedWorkspaces([]);
  });

  it("keeps Start disabled after create acceptance until the Hub projection reports an active workspace", async () => {
    render(<TaskHubView />);
    const startButton = screen.getByRole("button", { name: "localTask.actions.startWorkspaceForTask: Ship Task Hub" });

    await userEvent.setup().click(startButton);
    await waitFor(() => expect(startButton.getAttribute("disabled")).not.toBeNull());
    fireEvent.click(startButton);

    expect(workspaceCommands.createWorkspaceForLocalTask).toHaveBeenCalledOnce();
    expect(screen.queryByText("localTask.workspace.details")).toBeNull();
  });

  it("reports a rejected launch and lets the user start again", async () => {
    workspaceCommands.createWorkspaceForLocalTask.mockRejectedValueOnce(new Error("Branch exists"));
    render(<TaskHubView />);
    const startButton = screen.getByRole("button", { name: "localTask.actions.startWorkspaceForTask: Ship Task Hub" });

    await userEvent.setup().click(startButton);

    await waitFor(() =>
      expect(toastStore.getState().queue).toEqual([expect.objectContaining({ message: "Branch exists" })]),
    );
    await waitFor(() => expect(startButton.getAttribute("disabled")).toBeNull());
    toastStore.setState({ queue: [] });
  });

  it("keeps each task's create action busy while concurrent launches are in progress", async () => {
    const secondTask = { ...task, id: "task-2", title: "Ship Workspace" };
    const resolveLaunches: Array<() => void> = [];
    workspaceCommands.createWorkspaceForLocalTask.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveLaunches.push(() => resolve("workspace-created"));
        }),
    );
    setMockHubTasks([task, secondTask]);
    render(<TaskHubView />);

    fireEvent.click(screen.getByRole("button", { name: "localTask.actions.startWorkspaceForTask: Ship Task Hub" }));
    fireEvent.click(screen.getByRole("button", { name: "localTask.actions.startWorkspaceForTask: Ship Workspace" }));

    await waitFor(() => {
      expect(
        screen
          .getByRole("button", { name: "localTask.actions.startWorkspaceForTask: Ship Task Hub" })
          .getAttribute("disabled"),
      ).not.toBeNull();
      expect(
        screen
          .getByRole("button", { name: "localTask.actions.startWorkspaceForTask: Ship Workspace" })
          .getAttribute("disabled"),
      ).not.toBeNull();
    });
    for (const resolveLaunch of resolveLaunches) resolveLaunch();
  });

  it("keeps a folder task resolved through a normal workspace reload, then removes it after the authoritative folder snapshot", () => {
    const folderWorkspace = {
      id: "folder-workspace-1",
      projectId: "",
      name: "My Folder",
      sourceBranch: "",
      branch: "",
      kind: "folder" as const,
    };
    setMockHubTasks([{ ...task, projectId: "folder-workspace-1", projectKind: "folder", projectName: "My Folder" }]);
    setMockHubProjectDisplayById({});
    seedWorkspaces([folderWorkspace]);
    render(<TaskHubView />);

    expect(screen.getByText("My Folder")).toBeTruthy();
    // A project list reload without workspaces leaves the folders alone.
    act(() => seedProjects(getProjects().map((project) => ({ ...project, workspaces: [] }))));

    expect(screen.getByText("My Folder")).toBeTruthy();
    expect(screen.queryByText("folder-workspace-1")).toBeNull();
    expect(screen.queryByRole("button", { name: "localTask.actions.startWorkspaceForTask: Ship Task Hub" })).toBeNull();

    act(() => seedWorkspaces([]));

    expect(screen.getByText("My Folder")).toBeTruthy();
    expect(screen.queryByText("folder-workspace-1")).toBeNull();
    expect(screen.queryByRole("button", { name: "localTask.actions.startWorkspaceForTask: Ship Task Hub" })).toBeNull();
  });

  it("renders the persisted folder name in the selected task sidebar when daemon details has no project", () => {
    const folderTask = { ...task, projectId: "folder-1", projectKind: "folder" as const, projectName: "My Folder" };
    setMockTaskDetailsMap({ [folderTask.id]: { task: folderTask, project: null, workspaces: [] } });
    setMockTaskDetailsLoadStateMap({ [folderTask.id]: "loaded" });
    setMockHubTasks([folderTask]);
    setMockHubProjectDisplayById({});
    render(<TaskHubView />);

    const taskRow = screen.getByText(folderTask.title).closest("button");
    if (!taskRow) throw new Error("Expected a folder task row button");
    fireEvent.click(taskRow);

    expect(screen.getByText("My Folder")).toBeTruthy();
  });

  it("renders daemon project metadata when renderer project state differs and omits global task chips", () => {
    setMockHubTasks([task, { ...task, id: "global-task", projectId: null, title: "Global task" }]);
    setMockHubProjectDisplayById({
      "project-1": { id: "project-1", name: "Daemon Project", icon: "rocket", color: "#3B82F6" },
    });
    render(<TaskHubView />);
    const daemonProjectChip = screen.getByText("Daemon Project").closest(".MuiChip-root");
    expect(daemonProjectChip).toBeTruthy();
    expect(screen.queryByText("Renderer Project")).toBeNull();
    expect(daemonProjectChip?.querySelector(".MuiChip-icon")?.textContent).toBe("project-icon-rocket");
    expect(daemonProjectChip?.querySelector("[style*='background']")).toBeNull();
    expect(screen.getByText("Global task").closest("button")?.querySelector(".MuiChip-root")).toBeNull();
  });

  it("falls back to the project ID when legacy task project metadata is unresolved", () => {
    setMockHubTasks([{ ...task, id: "legacy-task", projectId: "legacy-project", title: "Historical task" }]);
    setMockHubProjectDisplayById({});
    render(<TaskHubView />);
    const projectChip = screen.getByText("legacy-project").closest(".MuiChip-root");
    expect(projectChip).toBeTruthy();
    expect(projectChip?.querySelector(".MuiChip-icon")).toBeNull();
    expect(screen.queryByText("localTask.states.noValue")).toBeNull();
  });

  it("propagates catalog color tokens to Task Hub row tag chips", () => {
    setMockTagCatalog([{ id: "tag-backend", key: "backend", name: "backend", aliases: ["backend"], color: "#3B82F6" }]);
    setMockHubTasks([{ ...task, tagRefs: [{ id: "tag-backend", name: "backend" }] }]);
    render(<TaskHubView />);
    const chip = screen.getByText("backend").closest(".MuiChip-root");
    expect(chip?.querySelector("[data-tag-chip-dot]")).toBeTruthy();
    expect(chip?.querySelector(".MuiChip-icon")).toBeNull();
  });

  it("hides pagination when the Task Hub has one page", () => {
    render(<TaskHubView />);
    expect(screen.queryByRole("navigation", { name: "localTask.pagination.label" })).toBeNull();
  });
});
