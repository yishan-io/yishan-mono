import { chatStore } from "@renderer/domains/agent/state/chatStore";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { buildWorkspace } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, describe, expect, it, vi } from "vitest";
import { removeWorkspace } from "../commands/workspaceCaches";
import { workspaceCreateProgressStore } from "../state/workspaceCreateProgressStore";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { seedWorkspaces } from "../state/workspaceStore.testUtils";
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

const initialChat = chatStore.getState();
const initialProgress = workspaceCreateProgressStore.getState();
const initialNavigation = workspaceSelectionStore.getState();
let stop = () => {};

afterEach(() => {
  stop();
  chatStore.setState(initialChat, true);
  workspaceCreateProgressStore.setState(initialProgress, true);
  workspaceSelectionStore.setState(initialNavigation, true);
});

function spyOnCleanup() {
  const removeWorkspaceTaskCounts = vi.fn();
  chatStore.setState({ removeWorkspaceTaskCounts });
  return { removeWorkspaceTaskCounts };
}

describe("startWorkspaceListSync", () => {
  it("cleans up after a workspace that disappears", () => {
    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2")]);
    const { removeWorkspaceTaskCounts } = spyOnCleanup();
    stop = startWorkspaceListSync();

    removeWorkspace("workspace-1");

    expect(removeWorkspaceTaskCounts).toHaveBeenCalledWith(["workspace-1"]);
  });

  it("does nothing when the list is unchanged", () => {
    seedWorkspaces([workspace("workspace-1")]);
    const { removeWorkspaceTaskCounts } = spyOnCleanup();
    stop = startWorkspaceListSync();

    seedWorkspaces([workspace("workspace-1")]);

    expect(removeWorkspaceTaskCounts).not.toHaveBeenCalled();
  });

  it("clears the create progress of a workspace that became ready", () => {
    seedWorkspaces([workspace("workspace-1", { status: "provisioning" })]);
    workspaceCreateProgressStore.setState({
      progressByWorkspaceId: { "workspace-1": { workspaceId: "workspace-1" } as never },
    });
    spyOnCleanup();
    stop = startWorkspaceListSync();

    seedWorkspaces([workspace("workspace-1", { status: "active", localPath: "/tmp/workspace-1" })]);

    expect(workspaceCreateProgressStore.getState().progressByWorkspaceId["workspace-1"]).toBeUndefined();
  });

  it("moves the selection off a workspace that disappears", () => {
    seedProjects([{ id: "project-1", name: "One" }]);
    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2")]);
    workspaceSelectionStore.setState({ activeProjectId: "project-1", activeWorkspaceId: "workspace-2" });
    spyOnCleanup();
    stop = startWorkspaceListSync();

    removeWorkspace("workspace-2");

    expect(workspaceSelectionStore.getState()).toMatchObject({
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
    workspaceSelectionStore.setState({ activeProjectId: "project-2", activeWorkspaceId: "workspace-2" });
    const { removeWorkspaceTaskCounts } = spyOnCleanup();
    stop = startWorkspaceListSync();

    seedProjects(
      [
        { id: "project-1", name: "One" },
        { id: "project-2", name: "Two" },
      ],
      { visibleProjectIds: ["project-1"] },
    );

    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeProjectId: "project-1",
      activeWorkspaceId: "workspace-1",
    });
    expect(removeWorkspaceTaskCounts).not.toHaveBeenCalled();
  });
});
