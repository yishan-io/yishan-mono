// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seedProjects } from "../../../state/projectStore.testUtils";
import { workspaceSelectionStore } from "../../../state/workspaceSelectionStore";
import { seedWorkspaces } from "../../../state/workspaceStore.testUtils";
import { closeAllPopups, navigatorPopupStore, openCreateWorkspaceDialog } from "./navigatorPopupStore";

const initialSelection = workspaceSelectionStore.getState();

beforeEach(() => {
  seedProjects([
    { id: "git", name: "Git", sourceType: "git" },
    { id: "plain", name: "Plain", sourceType: "unknown" },
  ]);
  seedWorkspaces([{ id: "folder", kind: "folder", localPath: "/tmp/folder" }]);
});

afterEach(() => {
  closeAllPopups();
  workspaceSelectionStore.setState(initialSelection, true);
});

function openWith(activeProjectId: string, activeWorkspaceId = "") {
  workspaceSelectionStore.setState({ activeProjectId, activeWorkspaceId });
  openCreateWorkspaceDialog();
  return navigatorPopupStore.getState().popup;
}

describe("openCreateWorkspaceDialog", () => {
  it("opens for the selected project", () => {
    expect(openWith("git")).toEqual({ kind: "createWorkspace", projectId: "git" });
  });

  it("opens for the first visible project when none is selected", () => {
    expect(openWith("")).toEqual({ kind: "createWorkspace", projectId: "git" });
  });

  it("stays closed for a folder workspace and a project without git", () => {
    expect(openWith("git", "folder")).toBeNull();
    expect(openWith("plain")).toBeNull();
  });
});
