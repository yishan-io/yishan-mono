// @vitest-environment jsdom

import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveProject } from "../../../commands/projectOrderCommands";
import { reorderWorkspace } from "../../../commands/workspaceCommands";
import { workspaceSelectionStore } from "../../../state/workspaceSelectionStore";
import { NavigatorTree } from "./NavigatorTree";
import { buildTreeRows } from "./buildTreeRows";
import type { TreeProject, TreeWorkspace } from "./types";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 30,
    scrollToIndex: vi.fn(),
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, key: i, start: i * 30 })),
  }),
}));

vi.mock("../../../commands/projectOrderCommands", () => ({ moveProject: vi.fn() }));

vi.mock("../../../commands/workspaceCommands", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../commands/workspaceCommands")>()),
  reorderWorkspace: vi.fn(),
}));

const activateProject = vi.fn();
const activateWorkspace = vi.fn();
const onFold = vi.fn();

beforeEach(() => {
  workspaceSelectionStore.setState({
    activeProjectId: "",
    activeWorkspaceId: "",
    activateProject,
    activateWorkspace,
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderTree(projects: TreeProject[], workspaces: TreeWorkspace[], foldedProjectIds: string[] = []) {
  const rows = buildTreeRows({ projects, workspaces, foldedProjectIds, localFoldersLabel: "Local Folders" });
  render(<NavigatorTree rows={rows} onFold={onFold} />);
}

const project1 = { id: "project-1", name: "Project 1" };
const project2 = { id: "project-2", name: "Project 2" };
const workspace1 = { id: "workspace-1", name: "Workspace 1", projectId: "project-1" };
const workspace2 = { id: "workspace-2", name: "Workspace 2", projectId: "project-2" };
const folders = [{ id: "folder-1", name: "My Folder", projectId: "local-folder", isLocalFolder: true }];

describe("NavigatorTree", () => {
  it("hides the add-workspace action for a non-git project", () => {
    renderTree([{ ...project1, supportsGitFeatures: false }], [workspace1]);

    expect(screen.queryByLabelText("workspace.actions.add")).toBeNull();
    expect(screen.getByLabelText("project.actions.menu")).toBeTruthy();
  });

  it("moves workspace selection with the arrow keys across project boundaries, wrapping at the ends", () => {
    workspaceSelectionStore.setState({ activeWorkspaceId: "workspace-1" });
    renderTree([project1, project2], [workspace1, workspace2]);

    fireEvent.keyDown(screen.getByRole("tree"), { key: "ArrowDown" });
    expect(activateWorkspace).toHaveBeenLastCalledWith({ workspaceId: "workspace-2", projectId: "project-2" });

    fireEvent.keyDown(screen.getByRole("tree"), { key: "ArrowUp" });
    expect(activateWorkspace).toHaveBeenLastCalledWith({ workspaceId: "workspace-2", projectId: "project-2" });
  });

  it("selects and toggles a project when its row is clicked, and unfolds one without workspaces", () => {
    renderTree([project1, project2], [workspace1], ["project-2"]);

    fireEvent.click(screen.getByText("Project 1"));
    expect(activateProject).toHaveBeenLastCalledWith({ projectId: "project-1" });
    expect(onFold).toHaveBeenLastCalledWith("project-1", true);

    fireEvent.click(screen.getByText("Project 2"));
    expect(onFold).toHaveBeenLastCalledWith("project-2", false);
  });

  it("focuses the tree when a row is clicked", () => {
    renderTree([project1], [workspace1]);

    fireEvent.click(screen.getByText("Workspace 1"));
    expect(document.activeElement).toBe(screen.getByRole("tree"));
  });

  it("moves dragged projects and workspaces through their commands", () => {
    renderTree([project1, project2], [workspace1, { ...workspace2, projectId: "project-1" }]);
    const drag = (from: HTMLElement, to: HTMLElement) => {
      const dataTransfer = { effectAllowed: "", dropEffect: "" };
      fireEvent.dragStart(from, { dataTransfer });
      const over = createEvent.dragOver(to, { dataTransfer });
      Object.defineProperty(over, "clientY", { value: 1 });
      fireEvent(to, over);
      fireEvent.drop(to, { dataTransfer });
      fireEvent.dragEnd(from, { dataTransfer });
    };
    const row = (text: string) => screen.getByText(text).closest('[role="treeitem"]') as HTMLElement;

    drag(row("Workspace 2"), row("Workspace 1"));
    expect(reorderWorkspace).toHaveBeenCalledWith({
      draggedWorkspaceId: "workspace-2",
      targetWorkspaceId: "workspace-1",
      position: "after",
    });

    drag(row("Project 2"), row("Project 1"));
    expect(moveProject).toHaveBeenCalledWith("project-2", "project-1", "after");

    // Over another project's workspace it lands after that project; over its own, nowhere.
    vi.mocked(moveProject).mockClear();
    drag(row("Project 1"), row("Workspace 1"));
    expect(moveProject).not.toHaveBeenCalled();
    drag(row("Project 2"), row("Workspace 1"));
    expect(moveProject).toHaveBeenCalledWith("project-2", "project-1", "after");
  });
});

describe("NavigatorTree local folders", () => {
  it("shows folders under the group row, without create, menu or close actions", () => {
    renderTree([], folders);

    expect(screen.getByText("Local Folders")).toBeTruthy();
    expect(screen.getByTestId("workspace-folder-icon-folder-1")).toBeTruthy();
    expect(screen.queryByLabelText("workspace.actions.add")).toBeNull();
    expect(screen.queryByLabelText("project.actions.menu")).toBeNull();
    expect(screen.queryByTestId("workspace-actions-folder-1")).toBeNull();
  });

  it("folds the group from its chevron and its row, never selecting it as a project", () => {
    renderTree([], folders);

    fireEvent.click(screen.getByRole("button", { name: "project.actions.collapse" }));
    fireEvent.click(screen.getByText("Local Folders"));

    expect(onFold.mock.calls).toEqual([
      ["local-folder", true],
      ["local-folder", true],
    ]);
    expect(activateProject).not.toHaveBeenCalled();
  });

  it("selects a folder workspace with the sentinel project id", () => {
    renderTree([], folders);

    fireEvent.click(screen.getByTestId("workspace-row-folder-1"));
    expect(activateWorkspace).toHaveBeenCalledWith({ workspaceId: "folder-1", projectId: "local-folder" });
  });
});
