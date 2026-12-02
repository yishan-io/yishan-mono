import { describe, expect, it, vi } from "vitest";
import { createLocalTask, updateLocalTask } from "./localTaskDaemonClient";

const rpc = vi.hoisted(() => ({ "localTask.create": vi.fn(), "localTask.update": vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => rpc);
});

describe("Local Task tag mapping", () => {
  it("sends the UI's tag IDs to the daemon as tagRefs when creating", async () => {
    await createLocalTask({
      id: "d1f47ed0-8035-452e-9419-6bff5ea1c635",
      projectId: "project-1",
      organizationId: "org-1",
      title: "Ship desktop",
      priority: "high",
      tagIds: ["tag-desktop"],
    });

    expect(rpc["localTask.create"]).toHaveBeenCalledWith({
      id: "d1f47ed0-8035-452e-9419-6bff5ea1c635",
      projectId: "project-1",
      organizationId: "org-1",
      title: "Ship desktop",
      priority: "high",
      tagRefs: [{ id: "tag-desktop" }],
    });
  });

  it("sends tagRefs when updating, including an empty list that clears the tags", async () => {
    await updateLocalTask("task-1", { status: "done", tagIds: [] });

    expect(rpc["localTask.update"]).toHaveBeenCalledWith({ id: "task-1", status: "done", tagRefs: [] });
  });

  it("leaves the tags alone when the update names no tag IDs", async () => {
    await updateLocalTask("task-1", { status: "done" });

    expect(rpc["localTask.update"]).toHaveBeenCalledWith({ id: "task-1", status: "done" });
  });
});
