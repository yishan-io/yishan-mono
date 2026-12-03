// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seedProjects } from "../../../queries/projectData.testUtils";
import { seedWorkspaces } from "../../../queries/workspaceData.testUtils";
import { workspaceStore } from "../../../state/workspaceStore";
import { closeAllPopups, navigatorPopupStore, openCreateWorkspace } from "./navigatorPopupStore";

const initialWorkspaceState = workspaceStore.getState();

beforeEach(() => {
  seedProjects([
    { id: "git", name: "Git", sourceType: "git" },
    { id: "plain", name: "Plain", sourceType: "unknown" },
  ]);
  seedWorkspaces([{ id: "folder", kind: "folder", localPath: "/tmp/folder" }]);
});

afterEach(() => {
  closeAllPopups();
  workspaceStore.setState(initialWorkspaceState, true);
});

function openWith(activeProjectId: string, activeWorkspaceId = "") {
  workspaceStore.setState({ activeProjectId, activeWorkspaceId });
  openCreateWorkspace();
  return navigatorPopupStore.getState().popup;
}

describe("openCreateWorkspace", () => {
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
