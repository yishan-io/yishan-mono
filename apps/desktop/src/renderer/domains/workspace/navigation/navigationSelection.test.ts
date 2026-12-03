import { buildProject } from "@renderer/domains/workspace/queries/projectData.testUtils";
import { buildWorkspace } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { describe, expect, it } from "vitest";
import { resolveNavigationSelection } from "./navigationSelection";

const project = (id: string): ProjectWithWorkspaces => buildProject({ id });
const workspace = (id: string, projectId: string): WorkspaceRecord =>
  buildWorkspace({ id, projectId, name: id, sourceBranch: "main", branch: "main" });
const folder = (id: string): WorkspaceRecord => ({ ...workspace(id, ""), kind: "folder" });

describe("resolveNavigationSelection", () => {
  it("keeps the previous selection when its workspace is still shown", () => {
    const result = resolveNavigationSelection({
      projects: [project("repo-1"), project("repo-2")],
      workspaces: [workspace("ws-1", "repo-1"), workspace("ws-2", "repo-2")],
      visibleProjectIds: ["repo-1", "repo-2"],
      previousSelectedProjectId: "repo-2",
      previousSelectedWorkspaceId: "ws-2",
    });

    expect(result).toEqual({ selectedProjectId: "repo-2", selectedWorkspaceId: "ws-2" });
  });

  it("moves the selection off a hidden project to the first shown one", () => {
    const result = resolveNavigationSelection({
      projects: [project("repo-hidden"), project("repo-1")],
      workspaces: [workspace("ws-hidden", "repo-hidden"), workspace("ws-1", "repo-1")],
      visibleProjectIds: ["repo-1"],
      previousSelectedProjectId: "repo-hidden",
      previousSelectedWorkspaceId: "ws-hidden",
    });

    expect(result).toEqual({ selectedProjectId: "repo-1", selectedWorkspaceId: "ws-1" });
  });

  it("keeps a shown project selected when its workspace disappeared", () => {
    const result = resolveNavigationSelection({
      projects: [project("repo-1")],
      workspaces: [workspace("ws-other", "repo-1")],
      visibleProjectIds: ["repo-1"],
      previousSelectedProjectId: "repo-1",
      previousSelectedWorkspaceId: "ws-gone",
    });

    expect(result).toEqual({ selectedProjectId: "repo-1", selectedWorkspaceId: "ws-other" });
  });

  it("selects nothing when no project is shown", () => {
    const result = resolveNavigationSelection({
      projects: [project("repo-1")],
      workspaces: [workspace("ws-1", "repo-1")],
      visibleProjectIds: [],
    });

    expect(result).toEqual({ selectedProjectId: "", selectedWorkspaceId: "" });
  });

  it("keeps a selected local folder that is still loaded", () => {
    const result = resolveNavigationSelection({
      projects: [project("repo-1")],
      workspaces: [workspace("ws-1", "repo-1"), folder("folder-1")],
      visibleProjectIds: ["repo-1"],
      previousSelectedProjectId: "local-folder",
      previousSelectedWorkspaceId: "folder-1",
    });

    expect(result).toEqual({ selectedProjectId: "local-folder", selectedWorkspaceId: "folder-1" });
  });

  it("never falls back to a local folder", () => {
    const result = resolveNavigationSelection({
      projects: [],
      workspaces: [folder("folder-1")],
      visibleProjectIds: [],
      previousSelectedWorkspaceId: "folder-gone",
    });

    expect(result).toEqual({ selectedProjectId: "", selectedWorkspaceId: "" });
  });
});
