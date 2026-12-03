// @vitest-environment jsdom

import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { afterEach, describe, expect, it } from "vitest";
import { layoutStore } from "../../../state/layoutStore";
import { toggleTaskHub } from "./taskHub";

const initialSelection = workspaceSelectionStore.getState();
const initialOverlay = layoutStore.getState();

afterEach(() => {
  workspaceSelectionStore.setState(initialSelection, true);
  layoutStore.setState(initialOverlay, true);
});

describe("toggleTaskHub", () => {
  it("opens Task Hub and clears the workspace and project selection", () => {
    workspaceSelectionStore.setState({ activeProjectId: "project-1", activeWorkspaceId: "workspace-1" });

    toggleTaskHub();

    expect(layoutStore.getState().overlayPanel).toBe("tasks");
    expect(workspaceSelectionStore.getState()).toMatchObject({ activeProjectId: "", activeWorkspaceId: "" });
  });

  it("closes Task Hub without changing the cleared selection", () => {
    layoutStore.setState({ overlayPanel: "tasks" });

    toggleTaskHub();

    expect(layoutStore.getState().overlayPanel).toBeNull();
    expect(workspaceSelectionStore.getState()).toMatchObject({ activeProjectId: "", activeWorkspaceId: "" });
  });
});
