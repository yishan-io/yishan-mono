// @vitest-environment jsdom

import { startWorkspaceListSync, workspaceSelectionStore } from "@renderer/domains/workspace";
import { removeWorkspace } from "@renderer/domains/workspace/commands/workspaceCaches";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, describe, expect, it, vi } from "vitest";
import { layoutStore } from "../state/layoutStore";
import { tabStore } from "../tabs/state/tabStore";
import { startFileTreeRevealSync, startWorkspaceTabSync } from "./workspaceTabSync";

const workspace = (id: string) =>
  buildWorkspace({
    id,
    projectId: "project-1",
    name: id,
    sourceBranch: "main",
    branch: id,
  });

const initialTabs = tabStore.getState();
const initialLayout = layoutStore.getState();
const initialNavigation = workspaceSelectionStore.getState();
let stops: Array<() => void> = [];

afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
  tabStore.setState(initialTabs, true);
  layoutStore.setState(initialLayout, true);
  workspaceSelectionStore.setState(initialNavigation, true);
});

function spyOnTabs() {
  const retainWorkspaceTabs = vi.fn().mockReturnValue([]);
  const resolveTabForWorkspace = vi.fn();
  tabStore.setState({ retainWorkspaceTabs, resolveTabForWorkspace });
  return { retainWorkspaceTabs, resolveTabForWorkspace };
}

describe("startWorkspaceTabSync", () => {
  it("waits for the first load, then keeps only the loaded workspaces' tabs", () => {
    const { retainWorkspaceTabs } = spyOnTabs();
    stops.push(startWorkspaceTabSync());

    // Projects alone are not the whole list yet: the folders are still loading.
    seedProjects([{ id: "project-1", name: "One" }]);
    expect(retainWorkspaceTabs).not.toHaveBeenCalled();

    seedWorkspaces([workspace("workspace-1")]);
    expect(retainWorkspaceTabs).toHaveBeenLastCalledWith(["workspace-1"], expect.anything());
  });

  it("drops the tabs and right-pane state of a workspace that disappears", () => {
    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2")]);
    const { retainWorkspaceTabs, resolveTabForWorkspace } = spyOnTabs();
    layoutStore.getState().setRightPaneTab("workspace-1", "changes");
    stops.push(startWorkspaceTabSync());

    removeWorkspace("workspace-1");

    expect(retainWorkspaceTabs).toHaveBeenCalledTimes(1);
    expect(retainWorkspaceTabs).toHaveBeenCalledWith(["workspace-2"], expect.anything());
    expect(resolveTabForWorkspace).toHaveBeenCalledTimes(1);
    expect(layoutStore.getState().rightPaneTabByWorkspaceId["workspace-1"]).toBeUndefined();
  });

  it("cleans up after the selection moved off the closed workspace", () => {
    seedProjects([{ id: "project-1", name: "One" }]);
    seedWorkspaces([workspace("workspace-1"), workspace("workspace-2")]);
    workspaceSelectionStore.setState({ activeProjectId: "project-1", activeWorkspaceId: "workspace-2" });
    const { retainWorkspaceTabs } = spyOnTabs();
    retainWorkspaceTabs.mockImplementation(() => {
      expect(workspaceSelectionStore.getState().activeWorkspaceId).toBe("workspace-1");
      return [];
    });
    stops.push(startWorkspaceListSync());
    stops.push(startWorkspaceTabSync());

    removeWorkspace("workspace-2");

    expect(retainWorkspaceTabs).toHaveBeenCalledOnce();
  });

  it("does nothing when the list is unchanged", () => {
    seedWorkspaces([workspace("workspace-1")]);
    const { retainWorkspaceTabs } = spyOnTabs();
    stops.push(startWorkspaceTabSync());

    seedWorkspaces([workspace("workspace-1")]);

    expect(retainWorkspaceTabs).not.toHaveBeenCalled();
  });
});

describe("startFileTreeRevealSync", () => {
  it("shows the files panel of the active workspace when a folder is selected in the file tree", async () => {
    const { fileTreeStore } = await import("@renderer/domains/files");
    workspaceSelectionStore.setState({ activeWorkspaceId: "ws-1" });
    stops.push(startFileTreeRevealSync());

    fileTreeStore.getState().requestSelectFolderInFileTree("src");

    expect(layoutStore.getState().isRightPaneHiddenByWorkspaceId["ws-1"]).toBe(false);
    expect(layoutStore.getState().rightPaneTabByWorkspaceId["ws-1"]).toBe("files");
  });
});
