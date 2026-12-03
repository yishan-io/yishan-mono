import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  let gitChangedListener: ((payload: { workspaceWorktreePath: string }) => void) | undefined;
  return {
    isLoaded: true,
    inspectGitRepositoryPath: vi.fn(),
    promoteGitLocalProject: vi.fn(),
    workspaceState: { workspaces: [] as Array<{ id: string; projectId: string; localPath: string }> },
    projectState: { projects: [] as Array<{ id: string; sourceType: string }> },
    subscribe: vi.fn((_topic: string, listener: (payload: { workspaceWorktreePath: string }) => void) => {
      gitChangedListener = listener;
      return vi.fn();
    }),
    emitGitChanged: (workspaceWorktreePath: string) => {
      gitChangedListener?.({ workspaceWorktreePath });
    },
  };
});

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "git.inspectPath": mocks.inspectGitRepositoryPath });
});
vi.mock("@renderer/transport/daemon/events", () => ({ subscribeDaemonEvent: mocks.subscribe }));
vi.mock("../queries/workspaceLookups", () => ({
  getWorkspaces: () => mocks.workspaceState.workspaces,
  isWorkspaceListLoaded: () => mocks.isLoaded,
}));
vi.mock("../queries/projectLookups", () => ({
  getProjects: () => mocks.projectState.projects,
}));
vi.mock("../commands/promoteGitLocalProject", () => ({ promoteGitLocalProject: mocks.promoteGitLocalProject }));

import { rendererQueryClient } from "@renderer/query/queryClient";
import { startGitLocalPromotion } from "./gitLocalPromotion";

async function flushPromises(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  mocks.inspectGitRepositoryPath.mockReset();
  mocks.promoteGitLocalProject.mockReset();
  mocks.subscribe.mockClear();
  mocks.workspaceState.workspaces = [];
  mocks.projectState.projects = [];
});

describe("startGitLocalPromotion", () => {
  it("promotes a git-local project when initial inspection finds an origin remote", async () => {
    mocks.workspaceState.workspaces = [{ id: "workspace-1", projectId: "project-1", localPath: "/tmp/project" }];
    mocks.projectState.projects = [{ id: "project-1", sourceType: "git-local" }];
    mocks.inspectGitRepositoryPath.mockResolvedValue({
      isGitRepository: true,
      remoteUrl: "git@github.com:acme/project.git",
    });
    startGitLocalPromotion();
    await flushPromises();

    expect(mocks.inspectGitRepositoryPath).toHaveBeenCalledWith({ path: "/tmp/project" });
    expect(mocks.promoteGitLocalProject).toHaveBeenCalledWith("project-1", "git@github.com:acme/project.git");
  });

  it("waits for the list to load, then checks it once", async () => {
    mocks.workspaceState.workspaces = [{ id: "workspace-1", projectId: "project-1", localPath: "/tmp/project" }];
    mocks.projectState.projects = [{ id: "project-1", sourceType: "git-local" }];
    mocks.inspectGitRepositoryPath.mockResolvedValue({ isGitRepository: true });
    mocks.isLoaded = false;

    const stop = startGitLocalPromotion();
    expect(mocks.inspectGitRepositoryPath).not.toHaveBeenCalled();

    mocks.isLoaded = true;
    rendererQueryClient.setQueryData(["list"], 1);
    rendererQueryClient.setQueryData(["list"], 2);
    await flushPromises();
    stop();

    expect(mocks.inspectGitRepositoryPath).toHaveBeenCalledTimes(1);
  });

  it("skips projects without an origin remote", async () => {
    mocks.workspaceState.workspaces = [{ id: "workspace-1", projectId: "project-1", localPath: "/tmp/project" }];
    mocks.projectState.projects = [{ id: "project-1", sourceType: "git-local" }];
    mocks.inspectGitRepositoryPath.mockResolvedValue({ isGitRepository: true });

    startGitLocalPromotion();
    await flushPromises();

    expect(mocks.promoteGitLocalProject).not.toHaveBeenCalled();
  });

  it("checks a project when git changes in its primary path after a managed workspace was listed first", async () => {
    mocks.workspaceState.workspaces = [
      { id: "workspace-managed", projectId: "project-1", localPath: "/tmp/project-worktrees/task" },
      { id: "workspace-primary", projectId: "project-1", localPath: "/tmp/project" },
    ];
    mocks.projectState.projects = [{ id: "project-1", sourceType: "git-local" }];
    mocks.inspectGitRepositoryPath.mockResolvedValue({
      isGitRepository: true,
      remoteUrl: "https://github.com/acme/project.git",
    });
    startGitLocalPromotion();
    await flushPromises();
    mocks.inspectGitRepositoryPath.mockClear();
    mocks.promoteGitLocalProject.mockClear();

    mocks.emitGitChanged("/tmp/project");
    await flushPromises();

    expect(mocks.inspectGitRepositoryPath).toHaveBeenCalledWith({ path: "/tmp/project" });
    expect(mocks.promoteGitLocalProject).toHaveBeenCalledWith("project-1", "https://github.com/acme/project.git");
  });

  it("coalesces duplicate git.changed events while a project check is in flight", async () => {
    let resolveInspection!: (value: { isGitRepository: boolean; remoteUrl: string }) => void;
    mocks.workspaceState.workspaces = [{ id: "workspace-1", projectId: "project-1", localPath: "/tmp/project" }];
    mocks.projectState.projects = [{ id: "project-1", sourceType: "git-local" }];
    mocks.inspectGitRepositoryPath.mockReturnValue(
      new Promise((resolve) => {
        resolveInspection = resolve;
      }),
    );
    startGitLocalPromotion();
    mocks.emitGitChanged("/tmp/project");
    mocks.emitGitChanged("/tmp/project");
    resolveInspection({ isGitRepository: true, remoteUrl: "https://github.com/acme/project.git" });
    await flushPromises();

    expect(mocks.inspectGitRepositoryPath).toHaveBeenCalledTimes(1);
    expect(mocks.promoteGitLocalProject).toHaveBeenCalledTimes(1);
  });
});
