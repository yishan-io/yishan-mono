// @vitest-environment jsdom

import { workspaceStore } from "@renderer/domains/workspace";
import { afterEach, describe, expect, it } from "vitest";
import { layoutStore } from "../../../state/layoutStore";
import { toggleTaskHub } from "./taskHub";

const initialWorkspaceState = workspaceStore.getState();
const initialOverlay = layoutStore.getState();

afterEach(() => {
  workspaceStore.setState(initialWorkspaceState, true);
  layoutStore.setState(initialOverlay, true);
});

describe("toggleTaskHub", () => {
  it("opens Task Hub and clears the workspace and project selection", () => {
    workspaceStore.setState({ activeProjectId: "project-1", activeWorkspaceId: "workspace-1" });

    toggleTaskHub();

    expect(layoutStore.getState().overlayPanel).toBe("tasks");
    expect(workspaceStore.getState()).toMatchObject({ activeProjectId: "", activeWorkspaceId: "" });
  });

  it("closes Task Hub without changing the cleared selection", () => {
    layoutStore.setState({ overlayPanel: "tasks" });

    toggleTaskHub();

    expect(layoutStore.getState().overlayPanel).toBeNull();
    expect(workspaceStore.getState()).toMatchObject({ activeProjectId: "", activeWorkspaceId: "" });
  });
});
