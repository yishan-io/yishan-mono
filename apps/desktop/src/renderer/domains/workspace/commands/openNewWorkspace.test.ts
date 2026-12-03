import { afterEach, describe, expect, it, vi } from "vitest";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { openNewWorkspace } from "./openNewWorkspace";

const refresh = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../queries/workspaceListRefresh", () => ({ refreshWorkspaceLists: refresh }));

const initialSelection = workspaceSelectionStore.getState();

afterEach(() => {
  workspaceSelectionStore.setState(initialSelection, true);
  vi.restoreAllMocks();
});

describe("openNewWorkspace", () => {
  it("selects the workspace once the lists are refetched", async () => {
    let finishRefresh = () => {};
    refresh.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishRefresh = () => resolve(undefined);
        }),
    );

    const opened = openNewWorkspace("workspace-2", "project-1");
    expect(workspaceSelectionStore.getState().activeWorkspaceId).toBe("");

    finishRefresh();
    await opened;
    expect(workspaceSelectionStore.getState()).toMatchObject({
      activeWorkspaceId: "workspace-2",
      activeProjectId: "project-1",
    });
  });

  it("keeps the selection when the lists cannot be refetched", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    refresh.mockRejectedValueOnce(new Error("offline"));

    await openNewWorkspace("workspace-2", "project-1");

    expect(workspaceSelectionStore.getState().activeWorkspaceId).toBe("");
  });
});
