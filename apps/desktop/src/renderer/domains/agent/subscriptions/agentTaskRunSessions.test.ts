// @vitest-environment jsdom

import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import { describe, expect, it, vi } from "vitest";
import { agentSessionStore } from "../state/agentSessionStore";
import { startAgentTaskRunSessions } from "./agentTaskRunSessions";

describe("startAgentTaskRunSessions", () => {
  it("opens the chat of a task run when its workspace is created", () => {
    const bus = createDaemonEventTestBus();
    const open = vi.spyOn(agentSessionStore.getState(), "open");
    const stop = startAgentTaskRunSessions(bus.subscribe);

    bus.emit("workspace.create.completed", {
      workspaceId: "ws-1",
      worktreePath: "/tmp/ws-1",
      taskRunSessionId: "pi-1",
      taskRunTitle: "Fix the build",
    } as never);
    bus.emit("workspace.create.completed", { workspaceId: "ws-2", worktreePath: "/tmp/ws-2" } as never);

    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      title: "Fix the build",
      cwd: "/tmp/ws-1",
      sessionId: "pi-1",
    });
    stop();
    open.mockRestore();
  });

  it("opens a Claude Code task run as a Claude chat", () => {
    const bus = createDaemonEventTestBus();
    const open = vi.spyOn(agentSessionStore.getState(), "open");
    const stop = startAgentTaskRunSessions(bus.subscribe);

    bus.emit("workspace.create.completed", {
      workspaceId: "ws-1",
      worktreePath: "/tmp/ws-1",
      taskRunSessionId: "claude-1",
      taskRunTitle: "Fix the build",
      taskRunAgent: "claude",
    });

    expect(open).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "claude-1", agent: "claude" }));
    stop();
    open.mockRestore();
  });
});
