import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { afterEach, describe, expect, it } from "vitest";
import { overlayPanelStore } from "./overlayPanelStore";

const initialSelection = workspaceSelectionStore.getState();
const initialOverlay = overlayPanelStore.getState();

afterEach(() => {
  workspaceSelectionStore.setState(initialSelection, true);
  overlayPanelStore.setState(initialOverlay, true);
});

describe("toggleTaskHub", () => {
  it("opens Task Hub and clears the workspace and project selection", () => {
    workspaceSelectionStore.setState({ activeProjectId: "project-1", activeWorkspaceId: "workspace-1" });

    overlayPanelStore.getState().toggleTaskHub();

    expect(overlayPanelStore.getState().overlayPanel).toBe("tasks");
    expect(workspaceSelectionStore.getState()).toMatchObject({ activeProjectId: "", activeWorkspaceId: "" });
  });

  it("closes Task Hub without changing the cleared selection", () => {
    overlayPanelStore.setState({ overlayPanel: "tasks" });

    overlayPanelStore.getState().toggleTaskHub();

    expect(overlayPanelStore.getState().overlayPanel).toBeNull();
    expect(workspaceSelectionStore.getState()).toMatchObject({ activeProjectId: "", activeWorkspaceId: "" });
  });
});
