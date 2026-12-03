// @vitest-environment jsdom

import { apiMocks, rpcMocks, setupProjectDaemonTests } from "./projectDaemon.testSetup";

import { sessionStore } from "@renderer/domains/session";
import { describe, expect, it, vi } from "vitest";
import { seedProjects } from "../queries/projectData.testUtils";
import { getProjects } from "../queries/projectLookups";
import { seedWorkspaces } from "../queries/workspaceData.testUtils";
import { updateProjectConfig } from "./updateProjectConfig";

describe("updateProjectConfig", () => {
  setupProjectDaemonTests();

  it("persists config and updates local store fields", async () => {
    seedProjects([
      {
        id: "repo-1",
        name: "Repo 1",
        localPath: "/tmp/repo-1",
        repoKey: "repo-1",
      },
    ]);
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    apiMocks.updateProject.mockResolvedValueOnce({
      id: "repo-1",
      name: "Repo 1",
      sourceType: "git-local",
      repoProvider: null,
      repoUrl: null,
      repoKey: null,
      icon: "folder",
      color: "#1E66F5",
      setupScript: "npm ci",
      postScript: "rm -rf node_modules",
      contextEnabled: true,
      organizationId: "org-1",
      createdByUserId: "user-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await updateProjectConfig("repo-1", {
      name: "Repo 1",
      localPath: "/tmp/repo-1",
      contextEnabled: true,
      icon: "folder",
      color: "#1E66F5",
      setupScript: "npm ci",
      postScript: "rm -rf node_modules",
    });

    expect(apiMocks.updateProject).toHaveBeenCalledWith({
      organizationId: "org-1",
      projectId: "repo-1",
      name: "Repo 1",
      icon: "folder",
      color: "#1E66F5",
      setupScript: "npm ci",
      postScript: "rm -rf node_modules",
      contextEnabled: true,
    });
    expect(getProjects()[0]).toMatchObject({ setupScript: "npm ci", postScript: "rm -rf node_modules" });
    expect(rpcMocks.workspaceSyncContextLink).not.toHaveBeenCalled();
  });

  it("syncs context links across all project workspaces when contextEnabled changes", async () => {
    seedProjects([
      {
        id: "repo-1",
        repoKey: "repo-key",
        name: "Repo 1",
        localPath: "/tmp/repo-1",
        repoUrl: "",
        contextEnabled: false,
      },
    ]);
    seedWorkspaces([
      {
        id: "ws-primary",
        projectId: "repo-1",
        name: "local",
        sourceBranch: "main",
        branch: "main",
        localPath: "/tmp/repo-1",
      },
      {
        id: "ws-feature",
        projectId: "repo-1",
        name: "feature-x",
        sourceBranch: "main",
        branch: "feature-x",
        localPath: "/tmp/repo-1-worktrees/feature-x",
      },
      {
        id: "ws-other",
        projectId: "repo-2",
        name: "main",
        sourceBranch: "main",
        branch: "main",
        localPath: "/tmp/other-repo",
      },
    ]);
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    apiMocks.updateProject.mockResolvedValueOnce({
      id: "repo-1",
      name: "Repo 1",
      sourceType: "git-local",
      repoProvider: null,
      repoUrl: null,
      repoKey: "repo-key",
      icon: "folder",
      color: "#1E66F5",
      setupScript: "",
      postScript: "",
      contextEnabled: true,
      organizationId: "org-1",
      createdByUserId: "user-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    await updateProjectConfig("repo-1", {
      name: "Repo 1",
      localPath: "/tmp/repo-1",
      contextEnabled: true,
    });

    expect(rpcMocks.workspaceSyncContextLink).toHaveBeenCalledTimes(1);
    const call = (
      rpcMocks.workspaceSyncContextLink.mock.calls[0] as unknown as [
        { repoKey: string; enabled: boolean; worktreePaths: string[] },
      ]
    )[0];
    expect(call.repoKey).toBe("repo-key");
    expect(call.enabled).toBe(true);
    // Both workspaces for this project plus the project's own localPath (deduped).
    expect(new Set(call.worktreePaths)).toEqual(new Set(["/tmp/repo-1", "/tmp/repo-1-worktrees/feature-x"]));
    expect(call.worktreePaths).not.toContain("/tmp/other-repo");
  });

  it("does not sync context links when contextEnabled value is unchanged", async () => {
    seedWorkspaces([]);
    seedProjects([
      {
        id: "repo-1",
        repoKey: "repo-key",
        name: "Repo 1",
        localPath: "/tmp/repo-1",
        contextEnabled: false,
      },
    ]);
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    apiMocks.updateProject.mockResolvedValueOnce({
      id: "repo-1",
      name: "Repo 1 Renamed",
      sourceType: "git-local",
      repoProvider: null,
      repoUrl: null,
      repoKey: "repo-key",
      icon: "folder",
      color: "#1E66F5",
      setupScript: "",
      postScript: "",
      contextEnabled: true,
      organizationId: "org-1",
      createdByUserId: "user-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    await updateProjectConfig("repo-1", {
      name: "Repo 1 Renamed",
      contextEnabled: true,
    });

    expect(apiMocks.updateProject).toHaveBeenCalledWith({
      organizationId: "org-1",
      projectId: "repo-1",
      name: "Repo 1 Renamed",
      contextEnabled: true,
    });
  });

  it("rejects without an organization", async () => {
    sessionStore.setState({ selectedOrganizationId: undefined });
    seedProjects([{ id: "repo-1", name: "Repo 1" }]);

    await expect(updateProjectConfig("repo-1", { name: "Renamed" })).rejects.toThrow();
  });
});
