// @vitest-environment jsdom

import { rpcMocks, setupProjectDaemonTests } from "./projectDaemon.testSetup";

import { sessionStore } from "@renderer/domains/session";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { describe, expect, it, vi } from "vitest";
import { workspaceStore } from "../state/workspaceStore";
import { followWorkspaceListChanges } from "../subscriptions/workspaceListSync.testUtils";
import { getVisibleProjectIds } from "./projectLookups";
import { getProjects, isProjectsLoaded } from "./projectLookups";
import { refreshWorkspaceLists as loadWorkspaceSnapshot } from "./workspaceCache";
import { seedProjects, seedWorkspaces } from "./workspaceData.testUtils";
import { getWorkspaces, isWorkspaceListLoaded } from "./workspaceLookups";

function createDeferredPromise<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return {
    promise,
    resolve,
    reject,
  };
}

describe("refreshWorkspaceLists", () => {
  setupProjectDaemonTests();

  it("loads backend snapshot and hydrates store", async () => {
    followWorkspaceListChanges();
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
    });
    rpcMocks.listProjects.mockResolvedValueOnce([
      {
        id: "project-1",
        name: "Project 1",
        sourceType: "git",
        repoProvider: "github",
        repoUrl: "https://github.com/test/project-1.git",
        repoKey: "project-1",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        createdByUserId: "user-1",
        workspaces: [],
      },
    ]);

    await loadWorkspaceSnapshot();

    expect(rpcMocks.listProjects).toHaveBeenCalledWith({ organizationId: "org-1" });
    // Projects reconcile into the project store; workspaces (view models) into
    // the workspace store (D8: workspace store no longer holds projects).
    expect(getProjects()).toEqual([expect.objectContaining({ id: "project-1", name: "Project 1" })]);
    expect(getWorkspaces()).toEqual([]);
  });

  it("keeps the lists cached however long no refresh follows", async () => {
    vi.useFakeTimers();
    try {
      sessionStore.setState({
        organizations: [{ id: "org-1", name: "Org 1" }],
        selectedOrganizationId: "org-1",
      });
      rpcMocks.listProjects.mockResolvedValueOnce([]);
      await loadWorkspaceSnapshot();
      expect(isWorkspaceListLoaded()).toBe(true);

      await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);

      expect(isProjectsLoaded()).toBe(true);
      expect(isWorkspaceListLoaded()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves a project the daemon reports hidden out of the navigator while hydrating its workspaces", async () => {
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
    });
    rpcMocks.listProjects
      .mockResolvedValueOnce([
        {
          id: "project-1",
          name: "Project 1",
          sourceType: "git",
          repoProvider: "github",
          repoUrl: "https://github.com/test/project-1.git",
          repoKey: "project-1",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          createdByUserId: "user-1",
          workspaces: [],
        },
        {
          id: "project-2",
          name: "Project 2",
          sourceType: "git",
          repoProvider: "github",
          repoUrl: "https://github.com/test/project-2.git",
          repoKey: "project-2",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          createdByUserId: "user-1",
          workspaces: [],
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "project-1",
          name: "Project 1",
          sourceType: "git",
          repoProvider: "github",
          repoUrl: "https://github.com/test/project-1.git",
          repoKey: "project-1",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          createdByUserId: "user-1",
          workspaces: [],
        },
        {
          id: "project-2",
          name: "Project 2",
          sourceType: "git",
          repoProvider: "github",
          repoUrl: "https://github.com/test/project-2.git",
          repoKey: "project-2",
          hidden: true,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          createdByUserId: "user-1",
          workspaces: [
            {
              id: "workspace-new",
              organizationId: "org-1",
              projectId: "project-2",
              userId: "user-1",
              nodeId: "node-1",
              kind: "worktree",
              status: "active",
              branch: "feature-new",
              sourceBranch: "main",
              localPath: "/tmp/workspaces/project-2/feature-new",
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
        },
      ]);

    await loadWorkspaceSnapshot();
    expect(getVisibleProjectIds()).toEqual(["project-1", "project-2"]);
    await loadWorkspaceSnapshot();

    expect(getVisibleProjectIds()).toEqual(["project-1"]);
    expect(getWorkspaces()).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "workspace-new", projectId: "project-2" })]),
    );
  });

  it("merges daemon local folders after the org snapshot load()", async () => {
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
    });
    rpcMocks.listProjects.mockResolvedValueOnce([]);
    rpcMocks.workspaceListLocalFolders.mockResolvedValueOnce([
      { id: "folder-1", kind: "folder", localPath: "/tmp/folder-1", name: "Folder 1" },
    ]);

    await loadWorkspaceSnapshot();

    expect(rpcMocks.workspaceAdoptLocalFolders).toHaveBeenCalledWith({ organizationId: "org-1" });
    expect(rpcMocks.workspaceListLocalFolders).toHaveBeenCalledTimes(1);
    expect(rpcMocks.workspaceListLocalFolders).toHaveBeenCalledWith({ organizationId: "org-1" });
    expect(getWorkspaces()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "folder-1",
          kind: "folder",
          localPath: "/tmp/folder-1",
        }),
      ]),
    );
  });

  it("merges daemon local folders even when no org is selected", async () => {
    sessionStore.setState({
      organizations: [],
      selectedOrganizationId: "",
    });
    rpcMocks.workspaceListLocalFolders.mockResolvedValueOnce([
      { id: "folder-1", kind: "folder", localPath: "/tmp/folder-1", name: "Folder 1" },
    ]);

    await loadWorkspaceSnapshot();

    expect(rpcMocks.workspaceListLocalFolders).toHaveBeenCalledTimes(1);
    expect(getWorkspaces()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "folder-1",
          kind: "folder",
          localPath: "/tmp/folder-1",
        }),
      ]),
    );
  });

  it("restores the previously selected folder after a snapshot reload", async () => {
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
    });
    rpcMocks.listProjects.mockResolvedValueOnce([]);
    rpcMocks.workspaceListLocalFolders.mockResolvedValueOnce([
      { id: "folder-1", kind: "folder", localPath: "/tmp/folder-1", name: "Folder 1" },
    ]);
    // The user is viewing a folder before the snapshot reload. The snapshot
    // selection only considers project workspaces, so it would otherwise fall
    // back to the first org workspace; it must stay on the folder.
    workspaceStore.setState({
      activeWorkspaceId: "folder-1",
      activeProjectId: LOCAL_FOLDER_PROJECT_ID,
    });
    seedWorkspaces([
      {
        id: "folder-1",
        projectId: LOCAL_FOLDER_PROJECT_ID,
        name: "Folder 1",
        sourceBranch: "",
        branch: "",
        localPath: "/tmp/folder-1",
        kind: "folder",
      },
    ]);

    await loadWorkspaceSnapshot();

    expect(workspaceStore.getState().activeWorkspaceId).toBe("folder-1");
    expect(workspaceStore.getState().activeProjectId).toBe(LOCAL_FOLDER_PROJECT_ID);
  });

  it("loads visible hydrated workspaces without reopening them in daemon", async () => {
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
      daemonId: "node-1",
    });
    seedProjects(getProjects(), { visibleProjectIds: ["project-1"] });
    rpcMocks.listProjects.mockResolvedValueOnce([
      {
        id: "project-1",
        name: "Project 1",
        sourceType: "git",
        repoProvider: "github",
        repoUrl: "https://github.com/test/project-1.git",
        repoKey: "project-1",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        createdByUserId: "user-1",
        workspaces: [
          {
            id: "workspace-1",
            organizationId: "org-1",
            projectId: "project-1",
            userId: "user-1",
            nodeId: "node-1",
            kind: "worktree",
            status: "active",
            branch: "feature-a",
            sourceBranch: "main",
            localPath: "/tmp/workspaces/project-1/feature-a",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      },
    ]);

    await loadWorkspaceSnapshot();

    expect(rpcMocks.workspaceList).not.toHaveBeenCalled();
  });

  it("does not open visible hydrated workspaces from another node", async () => {
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
      daemonId: "node-1",
    });
    seedProjects(getProjects(), { visibleProjectIds: ["project-1"] });
    rpcMocks.listProjects.mockResolvedValueOnce([
      {
        id: "project-1",
        name: "Project 1",
        sourceType: "git",
        repoProvider: "github",
        repoUrl: "https://github.com/test/project-1.git",
        repoKey: "project-1",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        createdByUserId: "user-1",
        workspaces: [
          {
            id: "workspace-remote",
            organizationId: "org-1",
            projectId: "project-1",
            userId: "user-1",
            nodeId: "node-2",
            kind: "worktree",
            status: "active",
            branch: "feature-a",
            sourceBranch: "main",
            localPath: "/tmp/workspaces/project-1/feature-a",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      },
    ]);

    await loadWorkspaceSnapshot();

    expect(rpcMocks.workspaceList).not.toHaveBeenCalled();
  });

  it("ignores stale overlapping snapshot responses that would remove a visible workspace", async () => {
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
    });

    const olderSnapshot =
      createDeferredPromise<
        Array<{
          id: string;
          name: string;
          sourceType: "git";
          repoProvider: string;
          repoUrl: string;
          repoKey: string;
          createdAt: string;
          updatedAt: string;
          createdByUserId: string;
          workspaces: Array<Record<string, unknown>>;
        }>
      >();
    const newerSnapshot =
      createDeferredPromise<
        Array<{
          id: string;
          name: string;
          sourceType: "git";
          repoProvider: string;
          repoUrl: string;
          repoKey: string;
          createdAt: string;
          updatedAt: string;
          createdByUserId: string;
          workspaces: Array<Record<string, unknown>>;
        }>
      >();

    rpcMocks.listProjects
      .mockImplementationOnce(() => olderSnapshot.promise)
      .mockImplementationOnce(() => newerSnapshot.promise);

    const olderLoad = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(rpcMocks.listProjects).toHaveBeenCalledTimes(1));

    seedProjects([
      {
        id: "project-1",
        name: "Project 1",
        localPath: "/tmp/project-1",
        sourceType: "git",
        repoProvider: "github",
        repoUrl: "https://github.com/test/project-1.git",
        repoKey: "project-1",
        icon: "folder",
        color: "#1E66F5",
        setupScript: "",
        postScript: "",
        contextEnabled: true,
        createdByUserId: "user-1",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        defaultBranch: "main",
        commands: [],
      },
    ]);
    seedWorkspaces([
      {
        id: "workspace-1",
        organizationId: "org-1",
        projectId: "project-1",
        name: "feature-a",
        sourceBranch: "main",
        branch: "feature-a",
        localPath: "/tmp/project-1/.worktrees/feature-a",
        nodeId: "node-1",
        kind: "managed",
      },
    ]);

    const newerLoad = loadWorkspaceSnapshot();

    newerSnapshot.resolve([
      {
        id: "project-1",
        name: "Project 1",
        sourceType: "git",
        repoProvider: "github",
        repoUrl: "https://github.com/test/project-1.git",
        repoKey: "project-1",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        createdByUserId: "user-1",
        workspaces: [
          {
            id: "workspace-1",
            organizationId: "org-1",
            projectId: "project-1",
            userId: "user-1",
            nodeId: "node-1",
            kind: "worktree",
            status: "active",
            branch: "feature-a",
            sourceBranch: "main",
            localPath: "/tmp/project-1/.worktrees/feature-a",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      },
    ]);
    await newerLoad;

    expect(getWorkspaces()).toEqual([
      expect.objectContaining({
        id: "workspace-1",
        localPath: "/tmp/project-1/.worktrees/feature-a",
      }),
    ]);

    olderSnapshot.resolve([
      {
        id: "project-1",
        name: "Project 1",
        sourceType: "git",
        repoProvider: "github",
        repoUrl: "https://github.com/test/project-1.git",
        repoKey: "project-1",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        createdByUserId: "user-1",
        workspaces: [],
      },
    ]);
    await olderLoad;

    expect(getWorkspaces()).toEqual([
      expect.objectContaining({
        id: "workspace-1",
        localPath: "/tmp/project-1/.worktrees/feature-a",
      }),
    ]);
  });
});
