// @vitest-environment jsdom

import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import type { SubagentRun } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { sendYsSubagentPrompt, stopYsSubagent } from "./ysSubagentCommands";

const mocks = vi.hoisted(() => ({ prompt: vi.fn(), continueSubagent: vi.fn(), stopSubagent: vi.fn() }));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.prompt": mocks.prompt,
    "agentSession.continueSubagent": mocks.continueSubagent,
    "agentSession.stopSubagent": mocks.stopSubagent,
  })),
);

const initialChats = agentChatStore.getState();
const initialSessions = agentSessionStore.getState();

const run = (runId: string, status: string, startedAt: number): SubagentRun => ({
  runId,
  childSessionId: "child",
  role: "explore",
  prompt: "find it",
  background: false,
  status,
  startedAt,
});

function openChild(...runs: SubagentRun[]): void {
  agentChatStore.getState().initSession("parent", "parent");
  agentChatStore.getState().replaceYsSubagentRuns("parent", runs);
  agentChatStore.getState().initSession("child", "child");
  agentSessionStore.getState().add({
    id: "child",
    workspaceId: "ws",
    cwd: "/repo",
    title: "explore",
    agent: "ys",
    view: "subagent",
    parentSessionId: "parent",
    status: "live",
  });
}

beforeEach(() => {
  mocks.prompt.mockResolvedValue({ disposition: "queued" });
  mocks.continueSubagent.mockResolvedValue({ runId: "r3", childSessionId: "child" });
});

afterEach(() => {
  agentChatStore.setState(initialChats, true);
  agentSessionStore.setState(initialSessions, true);
  vi.clearAllMocks();
});

describe("sendYsSubagentPrompt", () => {
  it("gives a finished subagent a follow-up task on its newest run", async () => {
    openChild(run("r2", "completed", 20), run("r1", "completed", 10));

    await sendYsSubagentPrompt("child", "and the timeout?", []);

    expect(mocks.continueSubagent).toHaveBeenCalledWith({
      sessionId: "parent",
      runId: "r2",
      prompt: "and the timeout?",
    });
    expect(mocks.prompt).not.toHaveBeenCalled();
  });

  it("steers a subagent at work", async () => {
    openChild(run("r1", "completed", 10), run("r2", "running", 20));

    await sendYsSubagentPrompt("child", "look in src too", []);

    expect(mocks.prompt).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "child", text: "look in src too" }));
    expect(mocks.continueSubagent).not.toHaveBeenCalled();
  });

  it("needs the parent chat's runs", async () => {
    openChild();

    await expect(sendYsSubagentPrompt("child", "more", [])).rejects.toThrow("parent chat");
  });
});

describe("stopYsSubagent", () => {
  it("marks the row failed when the stop is refused", async () => {
    openChild(run("r1", "running", 10));
    mocks.stopSubagent.mockRejectedValue(new Error("no"));

    await stopYsSubagent("parent", { childSessionId: "child", runId: "r1" });

    expect(agentChatStore.getState().sessionsByTabId.parent?.subagentCancelStates.child).toEqual({ status: "failed" });
  });
});
