import type { WorkspaceProjectRecord } from "@renderer/domains/project";
import type { WorkspaceItem } from "@renderer/domains/workspace";
import { describe, expect, it } from "vitest";
import { resolveSnapshotSelection } from "./snapshotReconciler";

const project = (id: string): WorkspaceProjectRecord => ({ id, name: id });
const workspace = (id: string, projectId: string): WorkspaceItem => ({
  id,
  projectId,
  repoId: projectId,
  name: id,
  title: id,
  sourceBranch: "main",
  branch: "main",
  summaryId: id,
});

describe("resolveSnapshotSelection", () => {
  it("keeps the previous selection when its workspace is still shown", () => {
    const result = resolveSnapshotSelection({
      projects: [project("repo-1"), project("repo-2")],
      workspaces: [workspace("ws-1", "repo-1"), workspace("ws-2", "repo-2")],
      visibleProjectIds: ["repo-1", "repo-2"],
      previousSelectedProjectId: "repo-2",
      previousSelectedWorkspaceId: "ws-2",
    });

    expect(result).toEqual({ selectedProjectId: "repo-2", selectedWorkspaceId: "ws-2" });
  });

  it("moves the selection off a hidden project to the first shown one", () => {
    const result = resolveSnapshotSelection({
      projects: [project("repo-hidden"), project("repo-1")],
      workspaces: [workspace("ws-hidden", "repo-hidden"), workspace("ws-1", "repo-1")],
      visibleProjectIds: ["repo-1"],
      previousSelectedProjectId: "repo-hidden",
      previousSelectedWorkspaceId: "ws-hidden",
    });

    expect(result).toEqual({ selectedProjectId: "repo-1", selectedWorkspaceId: "ws-1" });
  });

  it("keeps a shown project selected when its workspace disappeared", () => {
    const result = resolveSnapshotSelection({
      projects: [project("repo-1")],
      workspaces: [workspace("ws-other", "repo-1")],
      visibleProjectIds: ["repo-1"],
      previousSelectedProjectId: "repo-1",
      previousSelectedWorkspaceId: "ws-gone",
    });

    expect(result).toEqual({ selectedProjectId: "repo-1", selectedWorkspaceId: "ws-other" });
  });

  it("selects nothing when no project is shown", () => {
    const result = resolveSnapshotSelection({
      projects: [project("repo-1")],
      workspaces: [workspace("ws-1", "repo-1")],
      visibleProjectIds: [],
    });

    expect(result).toEqual({ selectedProjectId: "", selectedWorkspaceId: "" });
  });
});
