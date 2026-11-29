// @vitest-environment jsdom

import { projectStore } from "@renderer/domains/project";
import { workspaceStore } from "@renderer/domains/workspace";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useWorkspaceNavigatorTreeData } from "./useWorkspaceNavigatorTreeData";
import { useVisibleWorkspaceTree } from "./workspace-tree/useVisibleWorkspaceTree";

function workspace(id: string, createdAt?: string, projectId = "project-a", nodeId = "node-a") {
  return {
    id,
    createdAt,
    projectId,
    repoId: projectId,
    nodeId,
    name: id,
    title: id,
    sourceBranch: "main",
    branch: "main",
    summaryId: id,
  };
}

function mountTree() {
  return renderHook(() => {
    const tree = useWorkspaceNavigatorTreeData({ foldedProjectIds: [] });
    const visible = useVisibleWorkspaceTree({
      projects: tree.treeProjects,
      workspaces: tree.treeWorkspaces,
      expandedItemsOverride: tree.expandedTreeItems,
    });
    return { ...tree, ...visible };
  });
}

function loadProjects() {
  projectStore.getState().loadProjects(
    "org",
    [
      { id: "project-b", name: "B", key: "b" },
      { id: "project-a", name: "A", key: "a" },
    ],
    ["project-a", "project-b"],
    undefined,
    undefined,
  );
}

beforeEach(() => {
  workspaceStore.getState().loadLocalFolders([]);
});

describe("navigator order", () => {
  it("keeps the daemon's project and workspace order, grouping a project's rows by node", () => {
    loadProjects();
    workspaceStore
      .getState()
      .load("org", [
        workspace("b2", undefined, "project-b"),
        workspace("a-node-b", undefined, "project-a", "node-b"),
        workspace("a2"),
        workspace("a1"),
        workspace("b1", undefined, "project-b"),
      ]);
    workspaceStore.getState().loadLocalFolders([
      { id: "z", path: "/z" },
      { id: "a", path: "/a" },
    ]);

    const { result } = mountTree();

    expect(result.current.filteredProjects.map((project) => project.id)).toEqual(["project-b", "project-a"]);
    expect(result.current.treeWorkspaces.map((row) => row.id)).toEqual(["b2", "b1", "a2", "a1", "a-node-b", "z", "a"]);
  });
});
