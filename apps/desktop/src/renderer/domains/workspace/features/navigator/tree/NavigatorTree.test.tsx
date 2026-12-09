// @vitest-environment jsdom

import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveProject } from "../../../mutations/projectMutations";
import { reorderWorkspace } from "../../../mutations/workspaceMutations";
import { workspaceStore } from "../../../state/workspaceStore";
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

vi.mock("../../../mutations/projectMutations", () => ({ moveProject: vi.fn() }));

vi.mock("../../../mutations/workspaceMutations", () => ({ reorderWorkspace: vi.fn() }));

const activateProject = vi.fn();
const activateWorkspace = vi.fn();
const onFold = vi.fn();

beforeEach(() => {
  workspaceStore.setState({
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
  const rows = buildTreeRows({ projects, workspaces, foldedProjectIds });
  render(<NavigatorTree renderGitStatus={() => null} rows={rows} onFold={onFold} />);
}

const project1 = { id: "project-1", name: "Project 1" };
const project2 = { id: "project-2", name: "Project 2" };
const workspace1 = { id: "workspace-1", name: "Workspace 1", projectId: "project-1" };
const workspace2 = { id: "workspace-2", name: "Workspace 2", projectId: "project-2" };
const notesWorkspace = { id: "notes-primary", name: "Notes", projectId: "notes", kind: "local" as const };
const notes = { id: "notes", name: "Notes", folderWorkspace: notesWorkspace };

describe("NavigatorTree", () => {
  it("moves workspace selection with the arrow keys across project boundaries, wrapping at the ends", () => {
    workspaceStore.setState({ activeWorkspaceId: "workspace-1" });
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

describe("NavigatorTree folder projects", () => {
  it("shows a folder project as one row with its menu, without create, fold or workspace actions", () => {
    renderTree([notes], [notesWorkspace]);

    expect(screen.getByTestId("project-row-notes")).toBeTruthy();
    expect(screen.getByLabelText("project.actions.menu")).toBeTruthy();
    expect(screen.queryByLabelText("workspace.actions.add")).toBeNull();
    expect(screen.queryByRole("button", { name: "project.actions.collapse" })).toBeNull();
    expect(screen.queryByTestId("workspace-row-notes-primary")).toBeNull();
  });

  it("opens the folder project's workspace from its row", () => {
    renderTree([notes], [notesWorkspace]);

    fireEvent.click(screen.getByText("Notes"));

    expect(activateWorkspace).toHaveBeenCalledWith({ workspaceId: "notes-primary", projectId: "notes" });
    expect(activateProject).not.toHaveBeenCalled();
  });

  it("steps onto a folder project's row with the arrow keys", () => {
    workspaceStore.setState({ activeWorkspaceId: "workspace-1" });
    renderTree([project1, notes], [workspace1, notesWorkspace]);

    fireEvent.keyDown(screen.getByRole("tree"), { key: "ArrowDown" });

    expect(activateWorkspace).toHaveBeenLastCalledWith({ workspaceId: "notes-primary", projectId: "notes" });
  });
});
