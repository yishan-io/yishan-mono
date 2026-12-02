import { tabStore } from "@renderer/app/tabs/state/tabStore";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { overlayPanelStore } from "../state/overlayPanelStore";
import { startActivationSync } from "./activationSync";

const initialSelection = workspaceSelectionStore.getState();
const initialOverlay = overlayPanelStore.getState();
const initialTabs = tabStore.getState();
let stop = () => {};
const resolveTabForWorkspace = vi.fn();

beforeEach(() => {
  tabStore.setState({ resolveTabForWorkspace });
  stop = startActivationSync();
});

afterEach(() => {
  stop();
  workspaceSelectionStore.setState(initialSelection, true);
  overlayPanelStore.setState(initialOverlay, true);
  tabStore.setState(initialTabs, true);
  resolveTabForWorkspace.mockClear();
});

describe("startActivationSync", () => {
  it("closes an overlay and shows the workspace's tab when a workspace is activated", () => {
    overlayPanelStore.setState({ overlayPanel: "tasks" });

    workspaceSelectionStore.getState().activateWorkspace({ workspaceId: "workspace-1", projectId: "project-1" });

    expect(overlayPanelStore.getState().overlayPanel).toBeNull();
    expect(resolveTabForWorkspace).toHaveBeenCalledExactlyOnceWith("workspace-1");
  });

  it("shows the selected workspace's tab when a project is activated", () => {
    workspaceSelectionStore.setState({ activeWorkspaceId: "workspace-1" });
    overlayPanelStore.setState({ overlayPanel: "overview" });

    workspaceSelectionStore.getState().activateProject({ projectId: "project-1" });

    expect(overlayPanelStore.getState().overlayPanel).toBeNull();
    expect(resolveTabForWorkspace).toHaveBeenCalledExactlyOnceWith("workspace-1");
  });

  it("keeps the overlay when the activation clears the selection", () => {
    overlayPanelStore.setState({ overlayPanel: "tasks" });

    workspaceSelectionStore.getState().activateWorkspace({ workspaceId: "" });

    expect(overlayPanelStore.getState().overlayPanel).toBe("tasks");
  });

  it("does nothing when the selection is only kept valid", () => {
    overlayPanelStore.setState({ overlayPanel: "tasks" });

    workspaceSelectionStore.getState().setActiveWorkspaceId("workspace-2");
    workspaceSelectionStore.getState().setActiveProjectId("project-2");

    expect(overlayPanelStore.getState().overlayPanel).toBe("tasks");
    expect(resolveTabForWorkspace).not.toHaveBeenCalled();
  });
});
