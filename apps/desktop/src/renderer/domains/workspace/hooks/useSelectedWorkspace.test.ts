// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { seedProjects } from "../state/projectStore.testUtils";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { seedWorkspaces } from "../state/workspaceStore.testUtils";
import { useSelectedWorkspace } from "./useSelectedWorkspace";

const initialSelection = workspaceSelectionStore.getState();

afterEach(() => {
  workspaceSelectionStore.setState(initialSelection, true);
});

describe("useSelectedWorkspace", () => {
  it("follows the selection to the workspace and its project", () => {
    seedProjects([{ id: "p1", name: "Project" }]);
    seedWorkspaces([{ id: "w1", projectId: "p1", name: "w", sourceBranch: "", branch: "" }]);
    const { result } = renderHook(() => useSelectedWorkspace());

    act(() => workspaceSelectionStore.setState({ activeWorkspaceId: "w1" }));
    expect(result.current).toMatchObject({ workspaceId: "w1", workspace: { id: "w1" }, project: { id: "p1" } });

    act(() => workspaceSelectionStore.setState({ activeWorkspaceId: "not-loaded" }));
    expect(result.current).toEqual({ workspaceId: "not-loaded", workspace: undefined, project: undefined });
  });
});
