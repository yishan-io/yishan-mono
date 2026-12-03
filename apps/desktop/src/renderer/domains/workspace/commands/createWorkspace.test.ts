// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { initI18n } from "@renderer/i18n";
import { daemonClient } from "@renderer/transport/daemon";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetSeededProjects, seedProjects } from "../state/projectStore.testUtils";
import { workspaceCreateProgressStore } from "../state/workspaceCreateProgressStore";
import { getWorkspaces } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { createWorkspace } from "./createWorkspace";

const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "workspace.create": mocks.create });
});

const initialSession = sessionStore.getState();
const initialSelection = workspaceSelectionStore.getState();
const initialProgress = workspaceCreateProgressStore.getState();

beforeAll(async () => {
  await initI18n();
});

beforeEach(() => {
  sessionStore.setState({ selectedOrganizationId: "org-1" });
  seedProjects([{ id: "project-1", repoKey: "repo-1", localPath: "/projects/one" }]);
  mocks.create.mockResolvedValue({ id: "workspace-created" });
});

afterEach(() => {
  resetSeededProjects();
  sessionStore.setState(initialSession, true);
  workspaceSelectionStore.setState(initialSelection, true);
  workspaceCreateProgressStore.setState(initialProgress, true);
  vi.clearAllMocks();
});

const input = { projectId: "project-1", name: "  feature-a  ", sourceBranch: " main ", targetBranch: " feature-a " };

describe("createWorkspace", () => {
  it.each([
    [
      "organization",
      () => sessionStore.setState({ selectedOrganizationId: undefined }),
      "Select an organization before creating a workspace.",
    ],
    ["project", () => seedProjects([]), "The selected project is missing its repository key."],
    [
      "local path",
      () => seedProjects([{ id: "project-1", localPath: "" }]),
      "The selected project is missing its local path.",
    ],
  ])("rejects without a %s", async (_prerequisite, remove, message) => {
    remove();
    await expect(createWorkspace(input)).rejects.toThrow(message);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rejects without a source branch", async () => {
    await expect(createWorkspace({ ...input, sourceBranch: " " })).rejects.toThrow("Select a source branch");
  });

  it("asks the daemon and tracks progress, leaving the rows and the selection to the list refresh", async () => {
    workspaceSelectionStore.setState({ activeWorkspaceId: "existing", activeProjectId: "project-1" });

    await expect(createWorkspace(input)).resolves.toBe("workspace-created");

    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org-1",
        projectId: "project-1",
        repoKey: "repo-1",
        workspaceName: "feature-a",
        sourcePath: "/projects/one",
        sourceBranch: "main",
        targetBranch: "feature-a",
        contextEnabled: true,
      }),
    );
    expect(workspaceCreateProgressStore.getState().progressByWorkspaceId["workspace-created"]).toMatchObject({
      isComplete: false,
    });
    expect(getWorkspaces().map((workspace) => workspace.id)).toEqual(["project-1-primary"]);
    expect(workspaceSelectionStore.getState().activeWorkspaceId).toBe("existing");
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
    expect(workspaceCreateProgressStore.getState().progressByWorkspaceId).toEqual({});
  });
});
