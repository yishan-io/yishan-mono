import { tabStore } from "@renderer/app/tabs/state/tabStore";
import { workspaceStore } from "@renderer/domains/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layoutStore } from "../state/layoutStore";
import { startActivationSync } from "./activationSync";

const initialWorkspaceState = workspaceStore.getState();
const initialOverlay = layoutStore.getState();
const initialTabs = tabStore.getState();
let stop = () => {};
const selectWorkspaceTab = vi.fn();

beforeEach(() => {
  tabStore.setState({ selectWorkspaceTab });
  stop = startActivationSync();
});

afterEach(() => {
  stop();
  workspaceStore.setState(initialWorkspaceState, true);
  layoutStore.setState(initialOverlay, true);
  tabStore.setState(initialTabs, true);
  selectWorkspaceTab.mockClear();
});

describe("startActivationSync", () => {
  it("closes an overlay and shows the workspace's tab when a workspace is activated", () => {
    layoutStore.setState({ overlayPanel: "tasks" });

    workspaceStore.getState().activateWorkspace({ workspaceId: "workspace-1", projectId: "project-1" });

    expect(layoutStore.getState().overlayPanel).toBeNull();
    expect(selectWorkspaceTab).toHaveBeenCalledExactlyOnceWith("workspace-1");
  });

  it("shows the selected workspace's tab when a project is activated", () => {
    workspaceStore.setState({ activeWorkspaceId: "workspace-1" });
    layoutStore.setState({ overlayPanel: "overview" });

    workspaceStore.getState().activateProject({ projectId: "project-1" });

    expect(layoutStore.getState().overlayPanel).toBeNull();
    expect(selectWorkspaceTab).toHaveBeenCalledExactlyOnceWith("workspace-1");
  });

  it("keeps the overlay when the activation clears the selection", () => {
    layoutStore.setState({ overlayPanel: "tasks" });

    workspaceStore.getState().activateWorkspace({ workspaceId: "" });

    expect(layoutStore.getState().overlayPanel).toBe("tasks");
  });

  it("does nothing when the selection is only kept valid", () => {
    layoutStore.setState({ overlayPanel: "tasks" });

    workspaceStore.getState().setSelection({ workspaceId: "workspace-2" });
    workspaceStore.getState().setSelection({ projectId: "project-2" });

    expect(layoutStore.getState().overlayPanel).toBe("tasks");
    expect(selectWorkspaceTab).not.toHaveBeenCalled();
  });
});
