// @vitest-environment jsdom

import { workspacePreference } from "@renderer/domains/preferences";
import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { apiMocks, rpcMocks, setupProjectDaemonTests } from "./projectDaemon.testSetup";

import { sessionStore } from "@renderer/domains/session";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { describe, expect, it, vi } from "vitest";
import { getWorkspaces } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { seedWorkspaces } from "../state/workspaceStore.testUtils";
import { createProject } from "./createProject";

describe("createProject", () => {
  setupProjectDaemonTests();

  it("creates a non-git local folder on the daemon instead of the backend project api", async () => {
    // The folder lands in the cached folders, so the import-open path runs end to end.
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    rpcMocks.workspaceImportLocalPath.mockResolvedValueOnce({
      kind: "folder",
      folder: { id: "folder-1", localPath: "/tmp/plain-folder", name: "Plain Folder" },
    });

    await createProject({
      name: "Plain Folder",
      taskPrefix: "TEST",
      path: "/tmp/plain-folder",
    });

    expect(rpcMocks.workspaceImportLocalPath).toHaveBeenCalledWith({
      path: "/tmp/plain-folder",
      name: "Plain Folder",
      organizationId: "org-1",
    });
    expect(apiMocks.createProject).not.toHaveBeenCalled();
    expect(getWorkspaces()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "folder-1",
          kind: "folder",
          localPath: "/tmp/plain-folder",
          name: "Plain Folder",
        }),
      ]),
    );
    expect(rpcMocks.workspaceOpenProject).toHaveBeenCalledWith({
      workspaces: [
        {
          workspaceId: "folder-1",
          worktreePath: "/tmp/plain-folder",
          projectId: LOCAL_FOLDER_PROJECT_ID,
          orgId: "",
          kind: "folder",
        },
      ],
    });
    expect(rpcMocks.workspaceSyncContextLink).not.toHaveBeenCalled();
  });

  it("selects and activates the newly created local folder", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    rpcMocks.workspaceImportLocalPath.mockResolvedValueOnce({
      kind: "folder",
      folder: { id: "folder-new", localPath: "/tmp/new-folder", name: "New Folder" },
    });

    await createProject({
      name: "New Folder",
      taskPrefix: "TEST",
      path: "/tmp/new-folder",
    });

    expect(workspaceSelectionStore.getState().activeWorkspaceId).toBe("folder-new");
    expect(workspaceSelectionStore.getState().activeProjectId).toBe(LOCAL_FOLDER_PROJECT_ID);
    expect(workspaceSelectionStore.getState().activation.id).toBe("folder-new");
  });

  it("creates backend project and then appends store state", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    rpcMocks.workspaceImportLocalPath.mockResolvedValueOnce({
      kind: "git",
      remoteUrl: "https://github.com/test/repo-1.git",
      currentBranch: "main",
    });
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0);
    apiMocks.createProject.mockResolvedValueOnce({
      id: "project-1",
      name: "Repo 1",
      sourceType: "git",
      repoProvider: null,
      repoUrl: "https://github.com/test/repo-1.git",
      repoKey: "repo-1",
      icon: "atom",
      color: "#123456",
      workspaces: [],
    });

    try {
      await createProject({
        name: "Repo 1",
        taskPrefix: "TEST",
        path: "/tmp/repo-1",
      });
    } finally {
      randomSpy.mockRestore();
    }

    expect(apiMocks.createProject).toHaveBeenCalledWith({
      organizationId: "org-1",
      name: "Repo 1",
      taskPrefix: "TEST",
      sourceTypeHint: "git",
      repoUrl: "https://github.com/test/repo-1.git",
      nodeId: undefined,
      localPath: "/tmp/repo-1",
      contextEnabled: true,
      icon: "folder",
      color: "#1E66F5",
    });
    expect(apiMocks.updateProject).not.toHaveBeenCalled();
    expect(getWorkspaces()).toEqual([]);
    expect(rpcMocks.workspaceOpenProject).not.toHaveBeenCalled();
  });

  it("creates a git-local project from a plain local git repo via the backend api", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    seedWorkspaces([
      {
        id: "workspace-1",
        projectId: "project-plain",
        name: "local",
        sourceBranch: "",
        branch: "",
        localPath: "/tmp/plain-folder",
      },
    ]);

    // A git repo without a remote is git-local: still a backend project.
    rpcMocks.workspaceImportLocalPath.mockResolvedValueOnce({ kind: "git" });
    apiMocks.createProject.mockResolvedValueOnce({
      id: "project-plain",
      name: "Plain Git Repo",
      sourceType: "git-local",
      repoProvider: null,
      repoUrl: null,
      repoKey: "project-plain",
      contextEnabled: true,
      workspaces: [
        {
          id: "workspace-1",
          organizationId: "org-1",
          projectId: "project-plain",
          userId: "user-1",
          nodeId: "node-1",
          kind: "primary",
          status: "active",
          branch: null,
          sourceBranch: null,
          localPath: "/tmp/plain-folder",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    await createProject({
      name: "Plain Git Repo",
      taskPrefix: "TEST",
      path: "/tmp/plain-folder",
    });

    expect(apiMocks.createProject).toHaveBeenCalledWith({
      organizationId: "org-1",
      name: "Plain Git Repo",
      taskPrefix: "TEST",
      sourceTypeHint: "git-local",
      repoUrl: undefined,
      nodeId: undefined,
      localPath: "/tmp/plain-folder",
      contextEnabled: true,
      icon: expect.any(String),
      color: expect.any(String),
    });
    expect(rpcMocks.workspaceImportLocalPath).toHaveBeenCalledWith({
      path: "/tmp/plain-folder",
      name: "Plain Git Repo",
      organizationId: "org-1",
    });
    expect(getWorkspaces()).toEqual([
      expect.objectContaining({
        id: "workspace-1",
        projectId: "project-plain",
        localPath: "/tmp/plain-folder",
        nodeId: "node-1",
      }),
    ]);
    expect(rpcMocks.workspaceSyncContextLink).toHaveBeenCalledOnce();
    expect(rpcMocks.workspaceSyncContextLink).toHaveBeenCalledWith({
      repoKey: "project-plain",
      projectId: "project-plain",
      nonGit: false,
      enabled: true,
      worktreePaths: ["/tmp/plain-folder"],
    });
  });

  it("adds and opens the primary workspace for a git-local local folder via the backend api", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    // git-local (no remote) still flows through the backend api.project.create.
    rpcMocks.workspaceImportLocalPath.mockResolvedValueOnce({ kind: "git" });
    apiMocks.createProject.mockResolvedValueOnce({
      id: "project-plain",
      name: "Plain Git Repo",
      sourceType: "git-local",
      repoProvider: null,
      repoUrl: null,
      repoKey: "project-plain",
      contextEnabled: false,
      workspaces: [
        {
          id: "workspace-1",
          organizationId: "org-1",
          projectId: "project-plain",
          userId: "user-1",
          nodeId: "node-1",
          kind: "primary",
          status: "active",
          branch: "main",
          sourceBranch: "main",
          localPath: "/tmp/plain-folder",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    await createProject({
      name: "Plain Git Repo",
      taskPrefix: "TEST",
      path: "/tmp/plain-folder",
    });

    expect(apiMocks.createProject).toHaveBeenCalled();
    expect(rpcMocks.workspaceImportLocalPath).toHaveBeenCalledWith({
      path: "/tmp/plain-folder",
      name: "Plain Git Repo",
      organizationId: "org-1",
    });
    // The project row + its primary workspace reach the cache, and the
    // workspace is opened on the daemon immediately.
    expect(getWorkspaces()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "workspace-1",
          projectId: "project-plain",
          sourceBranch: "main",
          branch: "main",
          localPath: "/tmp/plain-folder",
          nodeId: "node-1",
        }),
      ]),
    );
    expect(rpcMocks.workspaceOpenProject).toHaveBeenCalledWith({
      workspaces: [
        {
          workspaceId: "workspace-1",
          worktreePath: "/tmp/plain-folder",
          projectId: "project-plain",
          orgId: "org-1",
        },
      ],
    });
    expect(rpcMocks.workspaceSyncContextLink).not.toHaveBeenCalled();
  });

  it("opens imported local primary workspace immediately on the daemon", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    rpcMocks.workspaceImportLocalPath.mockResolvedValueOnce({
      kind: "git",
      remoteUrl: "https://github.com/test/repo-1.git",
      currentBranch: "main",
    });
    apiMocks.createProject.mockResolvedValueOnce({
      id: "project-1",
      name: "Repo 1",
      sourceType: "git",
      repoProvider: null,
      repoUrl: "https://github.com/test/repo-1.git",
      repoKey: "repo-1",
      contextEnabled: true,
      workspaces: [
        {
          id: "workspace-1",
          organizationId: "org-1",
          projectId: "project-1",
          userId: "user-1",
          nodeId: "daemon-1",
          kind: "primary",
          status: "active",
          branch: "main",
          sourceBranch: "main",
          localPath: "/tmp/repo-1",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    let selectedWhenOpened: string | undefined;
    rpcMocks.workspaceOpenProject.mockImplementationOnce(async () => {
      selectedWhenOpened = workspaceSelectionStore.getState().activeProjectId;
      return { opened: [], skipped: [], errors: [] };
    });

    await createProject({
      name: "Repo 1",
      taskPrefix: "TEST",
      path: "/tmp/repo-1",
    });

    expect(apiMocks.createProject).toHaveBeenCalledWith({
      organizationId: "org-1",
      name: "Repo 1",
      taskPrefix: "TEST",
      sourceTypeHint: "git",
      repoUrl: "https://github.com/test/repo-1.git",
      nodeId: undefined,
      localPath: "/tmp/repo-1",
      contextEnabled: true,
      icon: expect.any(String),
      color: expect.any(String),
    });
    // The daemon opens the checkout before it is selected.
    expect(selectedWhenOpened).not.toBe("project-1");
    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeProjectId: "project-1",
      activeWorkspaceId: "workspace-1",
    });
  });

  it("uses workspace default context setting during project creation", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    seedPreference(workspacePreference, { isDefaultContextEnabled: false });
    apiMocks.createProject.mockResolvedValueOnce({
      id: "project-1",
      name: "Remote Repo",
      sourceType: "git",
      repoProvider: "github",
      repoUrl: "https://github.com/test/remote-repo.git",
      repoKey: "remote-repo",
      contextEnabled: false,
      workspaces: [],
    });

    await createProject({
      name: "Remote Repo",
      taskPrefix: "TEST",
      sourceTypeHint: "git",
      gitUrl: "https://github.com/test/remote-repo.git",
    });

    expect(apiMocks.createProject).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: "org-1", contextEnabled: false }),
    );
  });

  it("adds created backend workspace entries for remote projects", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    apiMocks.createProject.mockResolvedValueOnce({
      id: "project-remote-1",
      name: "Remote Repo",
      sourceType: "git",
      repoProvider: "github",
      repoUrl: "https://github.com/test/remote-repo.git",
      repoKey: "remote-repo",
      workspaces: [
        {
          id: "workspace-1",
          organizationId: "org-1",
          projectId: "project-remote-1",
          userId: "user-1",
          nodeId: "node-1",
          kind: "primary",
          status: "active",
          branch: "main",
          localPath: "/tmp/remote-repo",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    await createProject({
      name: "Remote Repo",
      taskPrefix: "TEST",
      sourceTypeHint: "git",
      gitUrl: "https://github.com/test/remote-repo.git",
    });

    expect(getWorkspaces()).toEqual([
      expect.objectContaining({
        id: "workspace-1",
        projectId: "project-remote-1",
        branch: "main",
        localPath: "/tmp/remote-repo",
        nodeId: "node-1",
      }),
    ]);
    expect(rpcMocks.workspaceOpenProject).not.toHaveBeenCalled();
  });

  it("rejects without an organization", async () => {
    sessionStore.setState({ selectedOrganizationId: undefined });

    await expect(
      createProject({ name: "Remote", taskPrefix: "REM", gitUrl: "https://example.com/repo.git" }),
    ).rejects.toThrow();
  });
});
