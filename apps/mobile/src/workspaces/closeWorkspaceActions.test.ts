import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DrawerProject } from "@/workspaces/drawerSections";

const mocked = vi.hoisted(() => ({ call: vi.fn(), openWorkspace: vi.fn(), showWorkspace: vi.fn(), current: "b" }));

vi.mock("@/connection/connectionActions", () => ({ getDaemonClient: () => ({ call: mocked.call }) }));
vi.mock("@/queryClient", () => ({ queryClient: { invalidateQueries: vi.fn().mockResolvedValue(undefined) } }));
vi.mock("@/workspaces/workspaceActions", () => ({ openWorkspace: mocked.openWorkspace }));
vi.mock("@/state/workspaceStore", () => ({
  useWorkspaceStore: { getState: () => ({ workspaceId: mocked.current, showWorkspace: mocked.showWorkspace }) },
}));

const { closeWorkspace, neighbourWorkspace } = await import("./closeWorkspaceActions");

const drawer = (...groups: string[][]): DrawerProject[] =>
  groups.map((ids, index) => ({
    projectId: `p${index}`,
    name: `p${index}`,
    icon: "",
    color: "",
    isFolder: false,
    workspaces: ids.map((id) => ({ id }) as WorkspaceRecord),
  }));

beforeEach(() => {
  mocked.call.mockReset().mockResolvedValue({});
  mocked.openWorkspace.mockReset().mockResolvedValue(undefined);
  mocked.showWorkspace.mockReset();
  mocked.current = "b";
});

describe("neighbourWorkspace", () => {
  it("picks the workspace before, else the one after, across projects", () => {
    const projects = drawer(["a", "b"], ["c"]);
    expect(neighbourWorkspace(projects, "b")).toBe("a");
    expect(neighbourWorkspace(projects, "a")).toBe("b");
    expect(neighbourWorkspace(drawer(["a"]), "a")).toBeNull();
  });
});

describe("closeWorkspace", () => {
  it("shows the neighbour, then closes the workspace with its worktree forced", async () => {
    await closeWorkspace("node", drawer(["a", "b"]), "b", true);
    expect(mocked.openWorkspace).toHaveBeenCalledWith("node", "a");
    expect(mocked.call).toHaveBeenCalledWith("workspace.close", {
      workspaceId: "b",
      removeBranch: true,
      forceWorktree: true,
      forceBranch: true,
    });
  });

  it("leaves the shown workspace alone when another one closes", async () => {
    await closeWorkspace("node", drawer(["a", "b", "c"]), "c", false);
    expect(mocked.openWorkspace).not.toHaveBeenCalled();
    expect(mocked.call).toHaveBeenCalledWith("workspace.close", expect.objectContaining({ removeBranch: false }));
  });

  it("opens the drawer when no workspace is left", async () => {
    await closeWorkspace("node", drawer(["b"]), "b", true);
    expect(mocked.showWorkspace).toHaveBeenCalledWith(null, true);
  });
});
