import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startAgentChatSession } from "../commands/agentChatCommands";
import { clearPiSessionHandle } from "../runtime/agentSessionRuntime";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { applySubagentLiveTranscripts } from "./agentChatSubagentEvents";

const rpc = vi.hoisted(() => ({ start: vi.fn(), attach: vi.fn(), send: vi.fn() }));
vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "pi.start": rpc.start,
    "pi.attach": rpc.attach,
    "pi.send": rpc.send,
  })),
);
vi.mock("./agentChatEventRouter", () => ({
  ensureAgentChatEventRouterReady: vi.fn(() => Promise.resolve()),
  registerAgentChatEventRouter: vi.fn(() => () => {}),
}));

const initialSessions = agentSessionStore.getState();
const store = () => agentChatStore.getState();

/** A sub-agent view of `childId` (the view's id is the child's session id) in the session store. */
function addSubagentView(childId: string, parentSessionId?: string) {
  agentSessionStore.getState().add({
    id: childId,
    workspaceId: "workspace",
    cwd: "/tmp",
    title: childId,
    view: "subagent",
    parentSessionId,
    status: "live",
  });
}

/** A sub-agent view that already has its transcript data in the chat store. */
function seedDetail(childId: string, parentSessionId?: string) {
  addSubagentView(childId, parentSessionId);
  store().initSession(childId, childId);
}
beforeEach(() => {
  vi.clearAllMocks();
  // No live process for the child: attach reports not found, then start resumes it.
  rpc.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
  rpc.start.mockResolvedValue({ sessionId: "child" });
  rpc.send.mockResolvedValue({ ok: true });
  agentChatStore.setState({ sessionsByTabId: {} });
  agentSessionStore.setState(initialSessions, true);
  store().initSession("parent-session", "parent-session");
});
afterEach(() => {
  clearPiSessionHandle("child");
  agentSessionStore.setState(initialSessions, true);
});

describe("live detail integration (slice B)", () => {
  it("seeds a command-opened running child after the parent end boundary", async () => {
    store().setSubagentSessionEndedAt("parent-session", 100);
    store().appendMessage("parent-session", {
      id: "new-child-run",
      role: "custom",
      customType: "pi-subagent-child",
      display: false,
      content: "",
      timestamp: 200,
      details: { event: "started", childSessionId: "child", agentId: "agent-child", agentName: "reader" },
    });
    applySubagentLiveTranscripts("parent-session", [
      { childSessionId: "child", messages: [{ id: "new", role: "assistant", content: "new body" }] },
    ]);
    const snapshot = store().sessionsByTabId["parent-session"]?.subagentSnapshots.child;
    expect(snapshot?.activity).toBe("running");
    addSubagentView("child", "parent-session");
    await startAgentChatSession("child");
    const seeded = store().sessionsByTabId.child;
    expect(seeded?.messages).toBe(snapshot?.messages);
    expect(seeded?.transcript).toBe(snapshot?.transcript);
    expect(seeded).toMatchObject({
      subagentSnapshotBinding: { parentSessionId: "parent-session", childSessionId: "child" },
      hasLoadedMessages: true,
      state: "running",
      isTurnActive: true,
    });
  });

  it("updates all valid targets atomically from retained cache, preserves parser coverage and seeds commands", async () => {
    seedDetail("child", "parent-session");
    seedDetail("child-legacy");
    seedDetail("child-foreign", "someone-else");
    const observed: boolean[] = [];
    const unsubscribe = agentChatStore.subscribe((state) => {
      if (state.sessionsByTabId["parent-session"]?.subagentSnapshots.child)
        observed.push(
          state.sessionsByTabId.child?.transcript ===
            state.sessionsByTabId["parent-session"].subagentSnapshots.child.transcript,
        );
    });
    applySubagentLiveTranscripts(
      "parent-session",
      ["child", "child-legacy", "child-foreign"].map((childSessionId) => ({
        childSessionId,
        status: "running" as const,
        thinkingLevel: "high",
        model: { id: "model", name: "Model" },
        coverage: { completeness: "partial" as const, omittedMessages: 7, reasons: ["messageLimit" as const] },
        messages: Array.from({ length: 101 }, (_, i) => ({
          id: `m${i}`,
          role: "assistant" as const,
          content: `body${i}`,
        })),
      })),
    );
    unsubscribe();
    expect(observed).toEqual([true]);
    const parent = store().sessionsByTabId["parent-session"];
    if (!parent) throw new Error("Expected parent session");
    for (const id of ["child", "child-legacy"]) {
      expect(store().sessionsByTabId[id]?.messages).toBe(parent.subagentSnapshots[id]?.messages);
      expect(store().sessionsByTabId[id]?.subagentSnapshotCoverage?.omittedMessages).toBe(8);
    }
    expect(store().sessionsByTabId["child-foreign"]?.hasLoadedMessages).toBe(false);
    // A view opened later is seeded from the parent's retained cache.
    agentSessionStore.getState().remove("child");
    store().removeSession("child");
    addSubagentView("child", "parent-session");
    await startAgentChatSession("child");
    expect(store().sessionsByTabId.child?.transcript).toBe(parent.subagentSnapshots.child?.transcript);
    expect(store().sessionsByTabId.child?.thinkingLevel).toBe("high");
    applySubagentLiveTranscripts("parent-session", [{ childSessionId: "child", messages: [] }]);
    expect(store().sessionsByTabId.child?.thinkingLevel).toBe("high");
    expect(store().sessionsByTabId.child?.currentModel?.id).toBe("model");
  });

  it("does not bypass the child budget or apply data without an actual parent", () => {
    seedDetail("child");
    applySubagentLiveTranscripts("missing", [
      { childSessionId: "child", messages: [{ id: "bad", role: "assistant", content: "bad" }] },
    ]);
    expect(store().sessionsByTabId.child?.hasLoadedMessages).toBe(false);
    applySubagentLiveTranscripts(
      "parent-session",
      Array.from({ length: 21 }, (_, i) => ({
        childSessionId: i === 0 ? "child" : `child${i}`,
        messages: [{ id: "m", role: "assistant", content: "body" }],
      })),
    );
    expect(store().sessionsByTabId["parent-session"]?.subagentSnapshots.child).toBeUndefined();
    expect(store().sessionsByTabId.child?.hasLoadedMessages).toBe(false);
  });
});

describe("final cache-only reopen regressions", () => {
  it.each(["endedAt", "error"])("uses normal history RPC after %s without inventing completion", async (boundary) => {
    applySubagentLiveTranscripts("parent-session", [
      {
        childSessionId: "child",
        status: "running",
        messages: [{ id: "cached", role: "assistant", content: "partial" }],
      },
    ]);
    if (boundary === "endedAt") store().setSubagentSessionEndedAt("parent-session", 100);
    else store().setSessionError("parent-session", "disconnected");
    expect(store().sessionsByTabId["parent-session"]?.transcript.childRuns?.get("child")).toBeUndefined();
    expect(store().sessionsByTabId["parent-session"]?.finishedSubagents).toEqual([]);
    addSubagentView("child", "parent-session");
    await startAgentChatSession("child");
    expect(rpc.start).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "child" }));
    for (const type of ["get_state", "get_messages", "get_available_models", "get_session_stats"]) {
      expect(rpc.send).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: "child",
          command: expect.objectContaining({ type }),
        }),
      );
    }
    expect(store().sessionsByTabId.child?.pendingHistoryRequest).not.toBeNull();
  });
});
