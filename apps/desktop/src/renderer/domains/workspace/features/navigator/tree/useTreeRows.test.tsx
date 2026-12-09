// @vitest-environment jsdom

import { seedProjects, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useTreeRows } from "./useTreeRows";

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

// Unmount the hook, so its cache subscription cannot render after the test
// environment is torn down.
afterEach(() => {
  cleanup();
});

function loadProjects() {
  seedProjects([
    { id: "project-b", name: "B" },
    { id: "project-a", name: "A" },
    { id: "notes", name: "Notes", sourceType: "folder" },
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
      { id: "notes-primary", projectId: "notes", kind: "primary", localPath: "/notes" },
    ]);

    const { result } = renderHook(() => useTreeRows([]));

    const ids = result.current.map((row) => row.id);
    expect(ids).toEqual([
      "project:project-b",
      "workspace:b2",
      "workspace:b1",
      "project:project-a",
      "workspace:a2",
      "workspace:a1",
      "workspace:a-node-b",
      "project:notes",
    ]);
    expect(result.current.at(-1)).toMatchObject({
      kind: "project",
      project: { folderWorkspace: { id: "notes-primary", kind: "local" } },
    });
  });
});
