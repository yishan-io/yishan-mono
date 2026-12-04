import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { splitPaneStore } from "../../../../../app/tabs/state/splitPaneStore";
import { tabStore } from "../../../../../app/tabs/state/tabStore";
import { handleAgentPiEvent } from "../../../runtime/agentChatPiEventHandler";
import { agentChatStore } from "../../../state/agentChatStore";
import { cancelSubagentRun } from "./cancelSubagentRun";

const initialAgentChatStoreState = agentChatStore.getState();
const initialTabStoreState = tabStore.getState();
const initialSplitPaneStoreState = splitPaneStore.getState();

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  attach: vi.fn(),
  stop: vi.fn(),
  send: vi.fn(),
  listSessions: vi.fn(),
  listActiveSessions: vi.fn(),
  getSessionFile: vi.fn(),
  listModels: vi.fn(),
  listProviders: vi.fn(),
  removeProvider: vi.fn(),
  rename: vi.fn(),
  runChatPrompt: vi.fn(),
  saveProvider: vi.fn(),
  closeAgentSession: vi.fn(),
  ensureChatSession: vi.fn(),
  getDetectionStatuses: vi.fn(),
  listDetectionStatuses: vi.fn(),
}));

vi.mock("@shared/ids/generateId", () => ({
  generateId: vi.fn(() => "generated-session-id"),
}));

vi.mock("@renderer/transport/daemon/events", () => ({
  subscribeDaemonEvent: vi.fn(() => () => {}),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "pi.attach": mocks.attach,
    "pi.getSessionFile": mocks.getSessionFile,
    "pi.listActiveSessions": mocks.listActiveSessions,
    "agent.listModels": mocks.listModels,
    "pi.listProviders": mocks.listProviders,
    "pi.listSessions": mocks.listSessions,
    "pi.removeProvider": mocks.removeProvider,
    "pi.rename": mocks.rename,
    "pi.saveProvider": mocks.saveProvider,
    "pi.send": mocks.send,
    "pi.start": mocks.start,
    "pi.stop": mocks.stop,
  })),
);

afterEach(() => {
  agentChatStore.setState(initialAgentChatStoreState, true);
  tabStore.setState(initialTabStoreState, true);
  splitPaneStore.setState(initialSplitPaneStoreState, true);
  // The reopen test leaves a deferred pi.stop implementation behind; reset it so
  // later tests never hang on an unresolved stop.
  mocks.stop.mockReset();
  vi.clearAllMocks();
});
describe("agentChatSubagentCommands subagent helpers", () => {
  it("sends a direct /agent-stop prompt without optimistic streaming state updates", async () => {
    agentChatStore.getState().initSession("parent-tab", "parent-session");

    await cancelSubagentRun({
      tabId: "parent-tab",
      sessionId: "parent-session",
      childSessionId: "agent-1",
      agentName: "Builder",
    });

    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenCalledWith({
      sessionId: "parent-session",
      command: {
        type: "prompt",
        message: "/agent-stop agent-1",
        streamingBehavior: undefined,
      },
    });
    expect(agentChatStore.getState().sessionsByTabId["parent-tab"]?.streamingMessage).toBeNull();
    // No running row existed, so the cancel state is cleared immediately.
    expect(agentChatStore.getState().sessionsByTabId["parent-tab"]?.subagentCancelStates).toEqual({});
  });

  it("uses steer behavior when cancelling while the parent session is running", async () => {
    agentChatStore.getState().initSession("parent-tab-running", "parent-session-running");
    agentChatStore.getState().setSessionState("parent-tab-running", "running");

    await cancelSubagentRun({
      tabId: "parent-tab-running",
      sessionId: "parent-session-running",
      childSessionId: "agent-running",
      agentName: "Builder",
    });

    expect(mocks.send).toHaveBeenNthCalledWith(1, {
      sessionId: "parent-session-running",
      command: {
        type: "prompt",
        message: "/agent-stop agent-running",
        streamingBehavior: "steer",
      },
    });
    expect(mocks.send).toHaveBeenNthCalledWith(2, {
      sessionId: "parent-session-running",
      command: {
        type: "prompt",
        message:
          "The user cancelled sub-agent Builder. Do not retry that sub-agent. Continue without it and explain any missing work if needed.",
        streamingBehavior: "steer",
      },
    });
  });

  it("marks the cancel failed when the run does not end within the confirmation bound", async () => {
    vi.useFakeTimers();
    agentChatStore.getState().initSession("parent-tab-stuck", "parent-session-stuck");
    agentChatStore.getState().replaceMessages("parent-tab-stuck", [
      {
        id: "started-entry",
        role: "custom",
        customType: "pi-subagent-child",
        content: "",
        details: {
          event: "started",
          agentId: "agent-stuck",
          agentName: "Builder",
          title: "Builder — stuck work",
          summary: "stuck work",
          childSessionId: "child-session-stuck",
        },
      },
    ]);

    const cancelPromise = cancelSubagentRun({
      tabId: "parent-tab-stuck",
      sessionId: "parent-session-stuck",
      childSessionId: "child-session-stuck",
      agentName: "Builder",
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await cancelPromise;

    expect(agentChatStore.getState().sessionsByTabId["parent-tab-stuck"]?.subagentCancelStates).toEqual({
      "child-session-stuck": { status: "failed" },
    });
    vi.useRealTimers();
  });

  it("clears the cancel state once the terminal entry removes the running row", async () => {
    vi.useFakeTimers();
    agentChatStore.getState().initSession("parent-tab-confirmed", "parent-session-confirmed");
    agentChatStore.getState().replaceMessages("parent-tab-confirmed", [
      {
        id: "started-entry",
        role: "custom",
        customType: "pi-subagent-child",
        content: "",
        details: {
          event: "started",
          agentId: "agent-cancel",
          agentName: "Builder",
          title: "Builder — cancel work",
          summary: "cancel work",
          childSessionId: "child-session-cancel",
        },
      },
    ]);

    const cancelPromise = cancelSubagentRun({
      tabId: "parent-tab-confirmed",
      sessionId: "parent-session-confirmed",
      childSessionId: "child-session-cancel",
      agentName: "Builder",
    });

    // The extension force-settles the hung run and writes the terminal entry.
    handleAgentPiEvent({
      sessionId: "parent-session-confirmed",
      tabId: "parent-tab-confirmed",
      workspaceId: "workspace-1",
      event: {
        type: "message_end",
        message: {
          id: "completed-entry",
          role: "custom",
          customType: "pi-subagent-child",
          content: "",
          details: {
            event: "completed",
            agentId: "agent-cancel",
            agentName: "Builder",
            childSessionId: "child-session-cancel",
            status: "cancelled",
          },
        },
      },
    });
    await cancelPromise;

    expect(agentChatStore.getState().sessionsByTabId["parent-tab-confirmed"]?.subagentCancelStates).toEqual({});
    vi.useRealTimers();
  });
});
