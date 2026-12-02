// @vitest-environment jsdom

import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useWorkspaceNavigatorTreeData } from "./useWorkspaceNavigatorTreeData";
import { useVisibleWorkspaceTree } from "./workspace-tree/useVisibleWorkspaceTree";

function workspace(id: string, createdAt?: string, projectId = "project-a", nodeId = "node-a") {
  return {
    id,
    createdAt,
    projectId,
    nodeId,
    name: id,
    sourceBranch: "main",
    branch: "main",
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
  seedProjects([
    { id: "project-b", name: "B" },
    { id: "project-a", name: "A" },
  ]);
}

describe("navigator order", () => {
  it("keeps the daemon's project and workspace order, grouping a project's rows by node", () => {
    loadProjects();
    seedWorkspaces([
      workspace("b2", undefined, "project-b"),
      workspace("a-node-b", undefined, "project-a", "node-b"),
      workspace("a2"),
      workspace("a1"),
      workspace("b1", undefined, "project-b"),
      { id: "z", kind: "folder", localPath: "/z" },
      { id: "a", kind: "folder", localPath: "/a" },
    ]);

    const { result } = mountTree();

    expect(result.current.filteredProjects.map((project) => project.id)).toEqual(["project-b", "project-a"]);
    expect(result.current.treeWorkspaces.map((row) => row.id)).toEqual(["b2", "b1", "a2", "a1", "a-node-b", "z", "a"]);
  });
});
