import { buildWorkspace, seedProjects } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, describe, expect, it } from "vitest";
import { removeWorkspace } from "../queries/workspaceCache";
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

  it.each([
    ["keeps a shown workspace", "ws-2", "project-2", ["ws-2", "project-2"]],
    ["keeps a shown project whose workspace disappeared", "gone", "project-2", ["ws-2", "project-2"]],
    ["keeps a loaded folder", "folder", "local-folder", ["folder", "local-folder"]],
    ["never falls back to a folder", "gone", "local-folder", ["ws-1", "project-1"]],
    ["moves off a hidden project", "ws-hidden", "hidden", ["ws-1", "project-1"]],
  ])("%s", (_name, workspaceId, projectId, expected) => {
    seedProjects([{ id: "hidden" }, { id: "project-1" }, { id: "project-2" }], {
      visibleProjectIds: ["project-1", "project-2"],
    });
    workspaceStore.setState({ activeProjectId: projectId, activeWorkspaceId: workspaceId });
    stop = startWorkspaceListSync();

    seedWorkspaces([
      workspace("ws-hidden", { projectId: "hidden" }),
      workspace("ws-1"),
      workspace("ws-2", { projectId: "project-2" }),
      workspace("folder", { projectId: "", kind: "folder" }),
    ]);

    const { activeWorkspaceId, activeProjectId } = workspaceStore.getState();
    expect([activeWorkspaceId, activeProjectId]).toEqual(expected);
  });

  it("selects nothing when no project is shown", () => {
    workspaceStore.setState({ activeProjectId: "", activeWorkspaceId: "gone" });
    seedProjects([]);
    stop = startWorkspaceListSync();
    seedWorkspaces([workspace("folder", { kind: "folder" })]);
    expect(workspaceStore.getState()).toMatchObject({ activeProjectId: "", activeWorkspaceId: "" });
  });
});
