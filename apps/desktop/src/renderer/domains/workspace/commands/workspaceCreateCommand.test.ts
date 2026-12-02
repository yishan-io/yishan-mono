// @vitest-environment jsdom

import { call } from "@renderer/rpc";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  addWorkspace: vi.fn(),
  activateWorkspace: vi.fn(),
  createWorkspace: vi.fn(),
  enqueueWorkspaceErrorNotice: vi.fn(),
  enqueueWorkspaceLifecycleWarnings: vi.fn(),
  projectState: { projects: [] as Array<Record<string, unknown>> },
  sessionState: { selectedOrganizationId: "org-1" },
  startWorkspaceCreateProgress: vi.fn(),
}));

vi.mock("@renderer/domains/project", async () => ({
  projectStore: { getState: () => mocks.projectState },
  getProjects: () => mocks.projectState.projects,
  projectPath: (await import("../../project/projectRules")).projectPath,
}));
vi.mock("@renderer/domains/session", () => ({ sessionStore: { getState: () => mocks.sessionState } }));
vi.mock("../../../domains/workspace/state/workspaceCreateProgressStore", () => ({
  workspaceCreateProgressStore: {
    getState: () => ({ startWorkspaceCreateProgress: mocks.startWorkspaceCreateProgress }),
  },
}));
vi.mock("../../../domains/workspace/state/workspaceLifecycleNoticeStore", () => ({
  enqueueWorkspaceErrorNotice: mocks.enqueueWorkspaceErrorNotice,
  enqueueWorkspaceLifecycleWarnings: mocks.enqueueWorkspaceLifecycleWarnings,
}));
vi.mock("@renderer/rpc", async () => {
  const { mockDaemonCalls } = await import("@renderer/rpc/daemonCallMock.testUtils");
  return mockDaemonCalls(() => ({ "workspace.create": mocks.createWorkspace }));
});
vi.mock("../state/workspaceSettingsStore", () => ({
  workspaceSettingsStore: { getState: () => ({ isDefaultContextEnabled: true }) },
}));
vi.mock("../state/workspaceStoreMutations", () => ({
  normalizeCreateWorkspaceInput: (input: { name: string }) => ({ normalizedName: input.name.trim() }),
}));

import { createWorkspace, notifyLifecycleScriptWarnings } from "./workspaceCreateCommand";

afterEach(() => {
  mocks.projectState.projects = [];
  mocks.sessionState.selectedOrganizationId = "org-1";
  vi.clearAllMocks();
});

describe("createWorkspace", () => {
  it.each([
    [
      "organization",
      () => {
        mocks.sessionState.selectedOrganizationId = "";
      },
      "Select an organization before creating a workspace.",
    ],
    [
      "repo key",
      () => {
        // A project missing from the list has no repository key to fall back on.
        mocks.projectState.projects = [];
      },
      "The selected project is missing its repository key.",
    ],
    [
      "local path",
      () => {
        mocks.projectState.projects = [{ id: "project-1", repoKey: "repo-1", workspaces: [] }];
      },
      "The selected project is missing its local path.",
    ],
  ])("shows a visible error when the %s prerequisite is missing", async (_prerequisite, setup, message) => {
    setup();

    await createWorkspace({ projectId: "project-1", name: "new-workspace", sourceBranch: "main" });

    expect(mocks.enqueueWorkspaceErrorNotice).toHaveBeenCalledWith({ title: "Failed to create workspace", message });
    expect(mocks.createWorkspace).not.toHaveBeenCalled();
  });

  it("accepts creation without adding or activating a renderer workspace row", async () => {
    mocks.projectState.projects = [
      { id: "project-1", repoKey: "repo-1", workspaces: [{ kind: "primary", localPath: "/projects/one" }] },
    ];
    mocks.createWorkspace.mockResolvedValue({ id: "workspace-created" });

    await expect(
      createWorkspace({ projectId: "project-1", name: "new-workspace", sourceBranch: "main" }),
    ).resolves.toBe("workspace-created");

    expect(mocks.startWorkspaceCreateProgress).toHaveBeenCalledWith("workspace-created");
    expect(mocks.addWorkspace).not.toHaveBeenCalled();
    expect(mocks.activateWorkspace).not.toHaveBeenCalled();
  });

  it("passes a Local Task ID to the daemon-owned create workflow with the long create timeout", async () => {
    mocks.projectState.projects = [
      { id: "project-1", repoKey: "repo-1", workspaces: [{ kind: "primary", localPath: "/projects/one" }] },
    ];
    mocks.createWorkspace.mockResolvedValue({ id: "workspace-created" });

    await createWorkspace({ projectId: "project-1", name: "task-one", sourceBranch: "main", localTaskId: "task-1" });

    expect(call).toHaveBeenCalledWith(
      "workspace.create",
      expect.objectContaining({ localTaskId: "task-1" }),
      2_400_000,
    );
  });

  it("shows a visible error when a requested node cannot be used", async () => {
    mocks.projectState.projects = [
      { id: "project-1", repoKey: "repo-1", workspaces: [{ kind: "primary", localPath: "/projects/one" }] },
    ];
    mocks.createWorkspace.mockRejectedValue(new Error("Selected node is offline"));

    await createWorkspace({ projectId: "project-1", name: "new-workspace", sourceBranch: "main", nodeId: "node-1" });

    expect(mocks.enqueueWorkspaceErrorNotice).toHaveBeenCalledWith({
      title: "Failed to create workspace",
      message: "Selected node is offline",
    });
  });
});

describe("notifyLifecycleScriptWarnings", () => {
  it("does nothing when warnings are absent", () => {
    notifyLifecycleScriptWarnings("workspace-1", undefined);
    notifyLifecycleScriptWarnings("workspace-1", []);

    expect(mocks.enqueueWorkspaceLifecycleWarnings).not.toHaveBeenCalled();
  });

  it("enqueues the warnings as the daemon sent them", () => {
    notifyLifecycleScriptWarnings("workspace-1", [
      {
        scriptKind: "setup",
        timedOut: true,
        message: "setup timed out",
        command: "yarn setup",
        stdoutExcerpt: "out",
        stderrExcerpt: "err",
        exitCode: null,
        signal: null,
        logFilePath: "/tmp/setup.log",
      },
    ]);

    expect(mocks.enqueueWorkspaceLifecycleWarnings).toHaveBeenCalledWith({
      workspaceName: "workspace-1",
      warnings: [
        {
          scriptKind: "setup",
          timedOut: true,
          message: "setup timed out",
          command: "yarn setup",
          stdoutExcerpt: "out",
          stderrExcerpt: "err",
          exitCode: null,
          signal: null,
          logFilePath: "/tmp/setup.log",
        },
      ],
    });
  });

  it("keeps several warnings in order", () => {
    notifyLifecycleScriptWarnings("workspace-1", [
      {
        scriptKind: "setup",
        timedOut: false,
        message: "first",
        command: "c1",
        stdoutExcerpt: "",
        stderrExcerpt: "",
        exitCode: null,
        signal: null,
        logFilePath: null,
      },
      {
        scriptKind: "setup",
        timedOut: false,
        message: "second",
        command: "c2",
        stdoutExcerpt: "",
        stderrExcerpt: "",
        exitCode: null,
        signal: null,
        logFilePath: null,
      },
    ]);

    const call = mocks.enqueueWorkspaceLifecycleWarnings.mock.calls[0];
    expect(call?.[0].warnings.map((warning: { message: string }) => warning.message)).toEqual(["first", "second"]);
  });
});
