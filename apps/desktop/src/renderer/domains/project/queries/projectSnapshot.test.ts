import type { WorkspaceRecord } from "@renderer/domains/workspace";
import { describe, expect, it } from "vitest";
import type { ProjectRecord } from "../api/types";
import { toProjectSnapshot } from "./projectSnapshot";

function buildProject(overrides: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id: "repo-1",
    name: "yishan-mono",
    sourceType: "git",
    repoProvider: "github",
    repoUrl: "https://github.com/yishan-io/yishan-mono",
    repoKey: "yishan-io/yishan-mono",
    icon: "code",
    color: "#1E66F5",
    setupScript: "",
    postScript: "",
    commands: null,
    contextEnabled: true,
    taskPrefix: "YISH",
    hidden: false,
    organizationId: "org-1",
    createdByUserId: "user-1",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function buildWorkspace(overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id: "ws-1",
    organizationId: "org-1",
    projectId: "repo-1",
    nodeId: "node-1",
    kind: "primary",
    status: "active",
    state: "active",
    branch: "main",
    sourceBranch: "main",
    localPath: "/worktrees/yishan-mono",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

const snapshotOf = (project: ProjectRecord, workspaces: WorkspaceRecord[]) =>
  toProjectSnapshot([{ ...project, workspaces }]);

describe("toProjectSnapshot", () => {
  it("maps projects and managed workspaces from the daemon list", () => {
    const result = snapshotOf(buildProject(), [buildWorkspace({ kind: "worktree" })]);

    expect(result.projects).toHaveLength(1);
    expect(result.projects[0]).toMatchObject({
      id: "repo-1",
      name: "yishan-mono",
      worktreePath: "/worktrees/yishan-mono",
      missing: false,
      taskPrefix: "YISH",
      hidden: false,
    });
    expect(result.projects[0]).not.toHaveProperty("workspaces");
    expect(result.workspaces[0]).toMatchObject({
      id: "ws-1",
      createdAt: "2026-01-01T00:00:00Z",
      // worktree rows use the branch as name and the path's file name as title
      name: "main",
      title: "yishan-mono",
      kind: "managed",
      status: "active",
    });
  });

  it("labels a primary workspace row with the local display name", () => {
    const result = snapshotOf(buildProject(), [buildWorkspace({ kind: "primary" })]);

    expect(result.workspaces[0]).toMatchObject({ name: "local", title: "local", kind: "local" });
  });

  it("shows a workspace's stored name", () => {
    const result = snapshotOf(buildProject(), [buildWorkspace({ kind: "worktree", name: "Checkout" })]);

    expect(result.workspaces[0]).toMatchObject({ name: "Checkout", title: "Checkout" });
  });

  it("drops closed workspace rows (tombstones)", () => {
    expect(snapshotOf(buildProject(), [buildWorkspace({ status: "closed" })]).workspaces).toHaveLength(0);
  });

  it("falls back to the file name for display when the repo name is empty", () => {
    expect(snapshotOf(buildProject({ name: "" }), [buildWorkspace()]).projects[0]?.name).toBe("yishan-mono");
  });

  it("keeps the daemon's project order", () => {
    const result = toProjectSnapshot([
      { ...buildProject({ id: "b" }), workspaces: [] },
      { ...buildProject({ id: "a" }), workspaces: [] },
    ]);

    expect(result.projects.map((project) => project.id)).toEqual(["b", "a"]);
  });
});
