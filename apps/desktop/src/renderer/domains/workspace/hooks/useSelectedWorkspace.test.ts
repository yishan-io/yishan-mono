// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { seedProjects } from "../queries/projectData.testUtils";
import { seedWorkspaces } from "../queries/workspaceData.testUtils";
import { workspaceStore } from "../state/workspaceStore";
import { useSelectedWorkspace } from "./useSelectedWorkspace";

const initialWorkspaceState = workspaceStore.getState();

afterEach(() => {
  workspaceStore.setState(initialWorkspaceState, true);
});

describe("useSelectedWorkspace", () => {
  it("follows the selection to the workspace and its project", () => {
    seedProjects([{ id: "p1", name: "Project" }]);
    seedWorkspaces([{ id: "w1", projectId: "p1", name: "w", sourceBranch: "", branch: "" }]);
    const { result } = renderHook(() => useSelectedWorkspace());

    act(() => workspaceStore.setState({ activeWorkspaceId: "w1" }));
    expect(result.current).toMatchObject({ workspaceId: "w1", workspace: { id: "w1" }, project: { id: "p1" } });

    act(() => workspaceStore.setState({ activeWorkspaceId: "not-loaded" }));
    expect(result.current).toMatchObject({ workspaceId: "not-loaded", workspace: undefined, project: undefined });
  });

  it("gives the selected project when it has no workspace", () => {
    seedProjects([{ id: "p1", name: "Project" }]);
    seedWorkspaces([]);
    const { result } = renderHook(() => useSelectedWorkspace());

    act(() => workspaceStore.setState({ activeProjectId: "p1", activeWorkspaceId: "" }));
    expect(result.current).toMatchObject({ workspace: undefined, projectId: "p1", project: { id: "p1" } });
  });
});
