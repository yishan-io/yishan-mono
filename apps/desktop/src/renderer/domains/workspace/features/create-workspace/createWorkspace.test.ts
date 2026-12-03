// @vitest-environment jsdom

import { daemonClient } from "@renderer/transport/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetSeededProjects, seedProjects } from "../../queries/workspaceData.testUtils";
import { getWorkspaces } from "../../queries/workspaceLookups";
import { workspaceStore } from "../../state/workspaceStore";
import { createWorkspace } from "./createWorkspace";

const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "workspace.create": mocks.create });
});

const initialWorkspaceState = workspaceStore.getState();

beforeEach(() => {
  seedProjects([{ id: "project-1", localPath: "/projects/one" }]);
  mocks.create.mockResolvedValue({ id: "workspace-created" });
});

afterEach(() => {
  resetSeededProjects();
  workspaceStore.setState(initialWorkspaceState, true);
  vi.clearAllMocks();
});

const input = { projectId: "project-1", name: "feature-a", sourceBranch: "main", targetBranch: "feature-a" };

describe("createWorkspace", () => {
  it("asks the daemon and tracks progress, leaving the rows and the selection to the list refresh", async () => {
    workspaceStore.setState({ activeWorkspaceId: "existing", activeProjectId: "project-1" });

    await expect(createWorkspace(input)).resolves.toBe("workspace-created");

    expect(mocks.create).toHaveBeenCalledWith({
      projectId: "project-1",
      workspaceName: "feature-a",
      branch: "feature-a",
      sourceBranch: "main",
    });
    expect(workspaceStore.getState().createStepsByWorkspaceId["workspace-created"]).toHaveLength(4);
    expect(getWorkspaces().map((workspace) => workspace.id)).toEqual(["project-1-primary"]);
    expect(workspaceStore.getState().activeWorkspaceId).toBe("existing");
  });

  it("passes the Local Task id and allows the daemon a long time to answer", async () => {
    await createWorkspace({ ...input, localTaskId: "task-1" });
    expect(daemonClient.call).toHaveBeenCalledWith(
      "workspace.create",
      expect.objectContaining({ localTaskId: "task-1" }),
      2_400_000,
    );
  });

  it("rejects and tracks nothing when the daemon does not accept", async () => {
    mocks.create.mockRejectedValue(new Error("Selected node is offline"));
    await expect(createWorkspace(input)).rejects.toThrow("Selected node is offline");
    expect(workspaceStore.getState().createStepsByWorkspaceId).toEqual({});
  });
});
