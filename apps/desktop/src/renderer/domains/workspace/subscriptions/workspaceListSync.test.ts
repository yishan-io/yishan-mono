import { seedProjects } from "@renderer/domains/workspace/queries/projectData.testUtils";
import { buildWorkspace } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, describe, expect, it } from "vitest";
import { removeWorkspace } from "../commands/workspaceCaches";
import { seedWorkspaces } from "../queries/workspaceData.testUtils";
import { workspaceStore } from "../state/workspaceStore";
import { startWorkspaceListSync } from "./workspaceListSync";

const workspace = (id: string, extra: Partial<WorkspaceRecord> = {}) =>
  buildWorkspace({
    id,
    projectId: "project-1",
    name: id,
    sourceBranch: "main",
    branch: id,
    ...extra,
  });

const initialWorkspaceState = workspaceStore.getState();
let stop = () => {};

afterEach(() => {
  stop();
  workspaceStore.setState(initialWorkspaceState, true);
});

describe("startWorkspaceListSync", () => {
  it("moves the selection off a workspace that disappears", () => {
    seedProjects([{ id: "project-1", name: "One" }]);
    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2")]);
    workspaceStore.setState({ activeProjectId: "project-1", activeWorkspaceId: "workspace-2" });
    stop = startWorkspaceListSync();

    removeWorkspace("workspace-2");

    expect(workspaceStore.getState()).toMatchObject({
      activeProjectId: "project-1",
      activeWorkspaceId: "workspace-1",
    });
  });

  it("moves the selection off a project that is hidden, though no workspace changed", () => {
    seedProjects([
      { id: "project-1", name: "One" },
      { id: "project-2", name: "Two" },
    ]);
    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2", { projectId: "project-2" })]);
    workspaceStore.setState({ activeProjectId: "project-2", activeWorkspaceId: "workspace-2" });
    stop = startWorkspaceListSync();

    seedProjects(
      [
        { id: "project-1", name: "One" },
        { id: "project-2", name: "Two" },
      ],
      { visibleProjectIds: ["project-1"] },
    );

    expect(workspaceStore.getState()).toMatchObject({
      activeProjectId: "project-1",
      activeWorkspaceId: "workspace-1",
    });
  });
});
