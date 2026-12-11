// @vitest-environment jsdom

import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import { describe, expect, it, vi } from "vitest";

const restore = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("../runtime/agentChatRestore", () => ({ restoreAgentChatSessionsFromDaemon: restore }));

const { agentSessionStore } = await import("../state/agentSessionStore");
const { startAgentChatAdoption } = await import("./agentChatAdoption");

const run = (sessionId: string, agent = "ys", state = "started") =>
  ({ agent, workspaceId: "ws-1", sessionId, state, occurredAt: "" }) as never;

describe("startAgentChatAdoption", () => {
  it("reads the open chats again when a chat it does not show starts a run", () => {
    const bus = createDaemonEventTestBus();
    const stop = startAgentChatAdoption(bus.subscribe);
    agentSessionStore
      .getState()
      .add({ id: "shown", workspaceId: "ws-1", cwd: "/ws", title: "", view: "full" } as never);

    bus.emit("agent.run.changed", run("shown"));
    bus.emit("agent.run.changed", run("phone", "claude"));
    bus.emit("agent.run.changed", run("phone", "ys", "finished"));
    expect(restore).not.toHaveBeenCalled();

    bus.emit("agent.run.changed", run("phone"));
    expect(restore).toHaveBeenCalledTimes(1);
    stop();
  });
});
