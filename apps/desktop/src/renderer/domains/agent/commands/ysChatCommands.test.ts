// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../state/agentChatStore";
import { compactYsSession, respondToYsUiRequest, sendYsPrompt, setYsModel, setYsThinkingLevel } from "./ysChatCommands";

const mocks = vi.hoisted(() => ({
  prompt: vi.fn(),
  compact: vi.fn(),
  respond: vi.fn(),
  setModel: vi.fn(),
  setThinking: vi.fn(),
}));

vi.mock("../daemon/daemonAgentSessionProcedures", () => ({
  abortAgentSession: vi.fn(),
  compactAgentSession: mocks.compact,
  promptAgentSession: mocks.prompt,
  respondAgentSessionUi: mocks.respond,
  setAgentSessionModel: mocks.setModel,
  setAgentSessionThinkingLevel: mocks.setThinking,
}));

const initialState = agentChatStore.getState();
const TAB = "tab-1";
const session = () => agentChatStore.getState().sessionsByTabId[TAB];
const rpcError = (reason: string) => Object.assign(new Error(reason), { data: { reason } });

beforeEach(() => {
  agentChatStore.getState().initSession(TAB, "s1");
  agentChatStore.getState().setSessionState(TAB, "idle");
});

afterEach(() => {
  agentChatStore.setState(initialState, true);
  vi.clearAllMocks();
});

describe("ysChatCommands", () => {
  it("starts a run on an idle session and shows it at once", async () => {
    mocks.prompt.mockResolvedValue({ disposition: "started" });
    await sendYsPrompt({ tabId: TAB, sessionId: "s1", message: "hi", images: [{ data: "AA", mimeType: "image/png" }] });
    expect(mocks.prompt).toHaveBeenCalledWith({
      sessionId: "s1",
      text: "hi",
      images: [{ data: "AA", mimeType: "image/png" }],
      delivery: "auto",
    });
    expect(session()?.state).toBe("running");
    expect(session()?.streamingMessage?.role).toBe("assistant");
  });

  it("steers a running session and leaves a handled prompt idle", async () => {
    agentChatStore.getState().setSessionState(TAB, "running");
    mocks.prompt.mockResolvedValue({ disposition: "queued" });
    await sendYsPrompt({ tabId: TAB, sessionId: "s1", message: "also" });
    expect(mocks.prompt).toHaveBeenCalledWith(expect.objectContaining({ delivery: "steer" }));

    agentChatStore.getState().setSessionState(TAB, "idle");
    mocks.prompt.mockResolvedValue({ disposition: "handled" });
    await sendYsPrompt({ tabId: TAB, sessionId: "s1", message: "/name x" });
    expect(session()?.state).toBe("idle");
    expect(session()?.streamingMessage).toBeNull();
  });

  it("refuses oversized images before the daemon sees them", async () => {
    const images = [{ data: "a".repeat(4 * 1024 * 1024 + 1), mimeType: "image/png" }];
    await expect(sendYsPrompt({ tabId: TAB, sessionId: "s1", message: "", images })).rejects.toThrow(/4 MiB/);
    expect(mocks.prompt).not.toHaveBeenCalled();
  });

  it("treats nothing to compact as done", async () => {
    mocks.compact.mockRejectedValue(rpcError("NOTHING_TO_COMPACT"));
    await expect(compactYsSession({ tabId: TAB, sessionId: "s1" })).resolves.toBeUndefined();
    mocks.compact.mockRejectedValue(rpcError("HOST_FAILURE"));
    await expect(compactYsSession({ tabId: TAB, sessionId: "s1" })).rejects.toThrow();
  });

  it("keeps the model and thinking level the daemon applied", async () => {
    mocks.setModel.mockResolvedValue({
      model: { provider: "deepseek", id: "pro", name: "Pro", reasoning: true, supportsImages: false },
    });
    mocks.setThinking.mockResolvedValue({ level: "medium" });
    await setYsModel({ tabId: TAB, sessionId: "s1", provider: "deepseek", modelId: "pro" });
    await setYsThinkingLevel({ tabId: TAB, sessionId: "s1", level: "xhigh" });
    expect(mocks.setModel).toHaveBeenCalledWith({ sessionId: "s1", model: { provider: "deepseek", id: "pro" } });
    expect(session()?.currentModel).toMatchObject({ provider: "deepseek", id: "pro" });
    expect(session()?.thinkingLevel).toBe("medium");
  });

  it("answers the pending question and dismisses one that already ended", async () => {
    agentChatStore.getState().setPendingUiRequest(TAB, { id: "q1", method: "confirm", title: "Go?" });
    await respondToYsUiRequest({ tabId: TAB, sessionId: "s1", requestId: "q1", response: { confirmed: true } });
    expect(mocks.respond).toHaveBeenCalledWith({ sessionId: "s1", requestId: "q1", answer: { confirmed: true } });
    expect(session()?.pendingUiRequest).toBeNull();

    agentChatStore.getState().setPendingUiRequest(TAB, { id: "q2", method: "input", title: "Name?" });
    mocks.respond.mockRejectedValue(rpcError("UI_REQUEST_EXPIRED"));
    await respondToYsUiRequest({ tabId: TAB, sessionId: "s1", requestId: "q2", response: { value: "zhe" } });
    expect(session()?.pendingUiRequest).toBeNull();
  });
});
