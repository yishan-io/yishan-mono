import { beforeEach, describe, expect, it, vi } from "vitest";

type Listener = (event: Record<string, unknown>) => void;

const mocked = vi.hoisted(() => ({
  call: vi.fn(),
  listeners: new Map<string, Listener>(),
  openSession: vi.fn(),
  openWorkspace: vi.fn(),
}));

vi.mock("@/connection/connectionActions", () => ({
  getDaemonClient: () => ({ call: mocked.call }),
  getDaemonEvents: () => (name: string, listener: Listener) => {
    mocked.listeners.set(name, listener);
    return () => mocked.listeners.delete(name);
  },
}));
vi.mock("@/queryClient", () => ({ queryClient: { invalidateQueries: vi.fn().mockResolvedValue(undefined) } }));
vi.mock("@/workspaces/workspaceActions", () => ({
  openSession: mocked.openSession,
  openWorkspace: mocked.openWorkspace,
}));

const { createWorkspaceWithAgent } = await import("./newWorkspaceActions");
const emit = (name: string, event: Record<string, unknown>) => mocked.listeners.get(name)?.(event);
const input = { projectId: "p", branch: "add-refresh", sourceBranch: "origin/main", prompt: "Add refresh" };

beforeEach(() => {
  mocked.call.mockReset();
  mocked.listeners.clear();
  mocked.openSession.mockReset().mockResolvedValue(undefined);
  mocked.openWorkspace.mockReset().mockResolvedValue(undefined);
});

describe("createWorkspaceWithAgent", () => {
  it("creates the workspace with a ys task run and opens its session once created", async () => {
    mocked.call.mockResolvedValue({ id: "ws-1" });
    const created = createWorkspaceWithAgent("node", input);
    await vi.waitFor(() => expect(mocked.call).toHaveBeenCalled());
    emit("workspace.create.completed", { workspaceId: "ws-other", taskRunStatus: "started", taskRunSessionId: "x" });
    emit("workspace.create.completed", { workspaceId: "ws-1", taskRunStatus: "started", taskRunSessionId: "s-1" });
    await created;
    expect(mocked.call).toHaveBeenCalledWith("workspace.create", {
      projectId: "p",
      branch: "add-refresh",
      sourceBranch: "origin/main",
      taskRun: { agentKind: "ys", prompt: "Add refresh" },
    });
    expect(mocked.openSession).toHaveBeenCalledWith("node", "ws-1", "ys:s-1");
    expect(mocked.listeners.size).toBe(0);
  });

  it("finishes when the create completed before its call answered", async () => {
    mocked.call.mockImplementation(async () => {
      emit("workspace.create.completed", { workspaceId: "ws-1", taskRunStatus: "failed" });
      return { id: "ws-1" };
    });
    await createWorkspaceWithAgent("node", input);
    // The agent did not start: the workspace opens without a session.
    expect(mocked.openWorkspace).toHaveBeenCalledWith("node", "ws-1");
  });

  it("fails with the daemon's message when the create failed", async () => {
    mocked.call.mockResolvedValue({ id: "ws-1" });
    const created = createWorkspaceWithAgent("node", input);
    await vi.waitFor(() => expect(mocked.call).toHaveBeenCalled());
    emit("workspace.create.failed", { workspaceId: "ws-1", message: "branch exists" });
    await expect(created).rejects.toThrow("branch exists");
    expect(mocked.listeners.size).toBe(0);
  });
});
