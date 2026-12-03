// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getProjects } from "../state/projectLookups";
import { projectStore } from "../state/projectStore";
import { workspaceCreateProgressStore } from "../state/workspaceCreateProgressStore";
import { getWorkspaces } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { createWorkspace } from "./createWorkspace";

const daemonMocks = vi.hoisted(() => ({
  createWorkspace: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => ({ "workspace.create": daemonMocks.createWorkspace }));
});

vi.mock("@renderer/toast/toastStore", () => ({
  showToast: vi.fn(),
}));

const initialProjectStoreState = projectStore.getState();
const initialSessionStoreState = sessionStore.getState();
const initialSelectionState = workspaceSelectionStore.getState();
const initialWorkspaceCreateProgressStoreState = workspaceCreateProgressStore.getState();

afterEach(() => {
  projectStore.setState(initialProjectStoreState, true);
  sessionStore.setState(initialSessionStoreState, true);
  workspaceSelectionStore.setState(initialSelectionState, true);
  workspaceCreateProgressStore.setState(initialWorkspaceCreateProgressStoreState, true);
  vi.clearAllMocks();
});

describe("createWorkspace acceptance", () => {
  it("does not add or activate the accepted workspace", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    seedWorkspaces([
      {
        id: "workspace-existing",
        projectId: "project-existing",
        name: "Existing workspace",
        sourceBranch: "main",
        branch: "existing",
      },
    ]);
    seedProjects([
      ...getProjects(),
      {
        id: "project-created",
        name: "Created project",
        localPath: "/tmp/project-created",
        repoKey: "project-created",
      },
    ]);
    workspaceSelectionStore.setState({
      activeWorkspaceId: "workspace-existing",
      activeProjectId: "project-existing",
    });
    daemonMocks.createWorkspace.mockResolvedValueOnce({ id: "workspace-created" });

    await createWorkspace({
      projectId: "project-created",
      name: "created",
      sourceBranch: "main",
      targetBranch: "created",
    });

    expect(getWorkspaces()).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "workspace-existing", projectId: "project-existing" })]),
    );
    expect(getWorkspaces()).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "workspace-created" })]));
    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeWorkspaceId: "workspace-existing",
      activeProjectId: "project-existing",
    });
  });
});
