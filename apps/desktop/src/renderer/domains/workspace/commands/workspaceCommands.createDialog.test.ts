// @vitest-environment jsdom

import { seedProjects } from "@renderer/domains/project/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectStore } from "../../project/state/projectStore";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { OPEN_CREATE_WORKSPACE_DIALOG_EVENT, openCreateWorkspaceDialog } from "./workspaceCommands";

const initialProjectStoreState = projectStore.getState();
const initialSelectionState = workspaceSelectionStore.getState();

afterEach(() => {
  projectStore.setState(initialProjectStoreState, true);
  workspaceSelectionStore.setState(initialSelectionState, true);
  vi.clearAllMocks();
});

describe("open create workspace dialog command", () => {
  it("dispatches open-create-workspace event using selected repo context", () => {
    workspaceSelectionStore.setState({
      activeProjectId: "repo-1",
    });

    const eventListener = vi.fn();
    window.addEventListener(OPEN_CREATE_WORKSPACE_DIALOG_EVENT, eventListener as EventListener);

    openCreateWorkspaceDialog();

    expect(eventListener).toHaveBeenCalledTimes(1);
    const dispatchedEvent = eventListener.mock.calls[0]?.[0] as CustomEvent<{ repoId: string }>;
    expect(dispatchedEvent.detail.repoId).toBe("repo-1");

    window.removeEventListener(OPEN_CREATE_WORKSPACE_DIALOG_EVENT, eventListener as EventListener);
  });

  it("does not dispatch open-create-workspace event for a folder workspace", () => {
    workspaceSelectionStore.setState({
      activeProjectId: "local-folder",
      activeWorkspaceId: "folder-workspace-1",
    });
    seedWorkspaces([
      {
        id: "folder-workspace-1",
        projectId: "local-folder",
        repoId: "folder-workspace-1",
        name: "Folder",
        title: "Folder",
        summaryId: "folder-workspace-1",
        sourceBranch: "",
        branch: "",
        worktreePath: "/tmp/plain-folder",
        kind: "folder",
      },
    ]);
    seedProjects([]);

    const eventListener = vi.fn();
    window.addEventListener(OPEN_CREATE_WORKSPACE_DIALOG_EVENT, eventListener as EventListener);

    openCreateWorkspaceDialog();

    expect(eventListener).not.toHaveBeenCalled();

    window.removeEventListener(OPEN_CREATE_WORKSPACE_DIALOG_EVENT, eventListener as EventListener);
  });

  it("does not dispatch open-create-workspace event for a non-git project", () => {
    workspaceSelectionStore.setState({
      activeProjectId: "project-plain",
    });

    seedProjects([{ id: "project-plain", name: "Plain", sourceType: "unknown" }]);

    const eventListener = vi.fn();
    window.addEventListener(OPEN_CREATE_WORKSPACE_DIALOG_EVENT, eventListener as EventListener);

    openCreateWorkspaceDialog();

    expect(eventListener).not.toHaveBeenCalled();

    window.removeEventListener(OPEN_CREATE_WORKSPACE_DIALOG_EVENT, eventListener as EventListener);
  });
});
