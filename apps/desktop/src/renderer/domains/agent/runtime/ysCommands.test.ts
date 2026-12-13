// @vitest-environment jsdom

import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../state/agentChatStore";
import {
  compactYsSession,
  respondToYsUiRequest,
  sendYsPrompt,
  setYsModel,
  setYsThinkingLevel,
  submitYsQuestionSet,
} from "./ysCommands";

const mocks = vi.hoisted(() => ({
  prompt: vi.fn(),
  compact: vi.fn(),
  respond: vi.fn(),
  setModel: vi.fn(),
  setThinking: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.compact": mocks.compact,
    "agentSession.prompt": mocks.prompt,
    "agentSession.respondUi": mocks.respond,
    "agentSession.setModel": mocks.setModel,
    "agentSession.setThinkingLevel": mocks.setThinking,
  })),
);

const initialState = agentChatStore.getState();
const TAB = "s1";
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

describe("ysCommands", () => {
  it("starts a run on an idle session and shows it at once", async () => {
    mocks.prompt.mockResolvedValue({ disposition: "started" });
    await sendYsPrompt({ sessionId: TAB, message: "hi", images: [{ data: "AA", mimeType: "image/png" }] });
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
    await sendYsPrompt({ sessionId: TAB, message: "also" });
    expect(mocks.prompt).toHaveBeenCalledWith(expect.objectContaining({ delivery: "steer" }));

    agentChatStore.getState().setSessionState(TAB, "idle");
    mocks.prompt.mockResolvedValue({ disposition: "handled" });
    await sendYsPrompt({ sessionId: TAB, message: "/name x" });
    expect(session()?.state).toBe("idle");
    expect(session()?.streamingMessage).toBeNull();
  });

  it("refuses oversized images before the daemon sees them", async () => {
    const images = [{ data: "a".repeat(4 * 1024 * 1024 + 1), mimeType: "image/png" }];
    await expect(sendYsPrompt({ sessionId: TAB, message: "", images })).rejects.toThrow(/4 MiB/);
    expect(mocks.prompt).not.toHaveBeenCalled();
  });

  it("reports a failed compaction and leaves a session with nothing to compact idle", async () => {
    agentChatStore.getState().setSessionState(TAB, "compacting");
    mocks.compact.mockRejectedValue(rpcError("NOTHING_TO_COMPACT"));
    await expect(compactYsSession(TAB)).rejects.toThrow();
    expect(session()?.state).toBe("idle");
    mocks.compact.mockRejectedValue(rpcError("HOST_FAILURE"));
    await expect(compactYsSession(TAB)).rejects.toThrow();
  });

  it("keeps the model and thinking level the daemon applied", async () => {
    mocks.setModel.mockResolvedValue({
      model: { provider: "deepseek", id: "pro", name: "Pro", reasoning: true, supportsImages: false },
    });
    mocks.setThinking.mockResolvedValue({ level: "medium" });
    await setYsModel(TAB, "deepseek", "pro");
    await setYsThinkingLevel(TAB, "xhigh");
    expect(mocks.setModel).toHaveBeenCalledWith({ sessionId: "s1", model: { provider: "deepseek", id: "pro" } });
    expect(session()?.currentModel).toMatchObject({ provider: "deepseek", id: "pro" });
    expect(session()?.thinkingLevel).toBe("medium");
  });

  it("answers the pending question and dismisses one that already ended", async () => {
    agentChatStore.getState().setPendingUiRequest(TAB, { id: "q1", method: "confirm", title: "Go?" });
    await respondToYsUiRequest(TAB, "q1", { confirmed: true });
    expect(mocks.respond).toHaveBeenCalledWith({ sessionId: "s1", requestId: "q1", answer: { confirmed: true } });
    expect(session()?.pendingUiRequest).toBeNull();

    agentChatStore.getState().setPendingUiRequest(TAB, { id: "q2", method: "input", title: "Name?" });
    mocks.respond.mockRejectedValue(rpcError("UI_REQUEST_EXPIRED"));
    await respondToYsUiRequest(TAB, "q2", { value: "zhe" });
    expect(session()?.pendingUiRequest).toBeNull();
  });

  it("submits a set's answers together, and keeps the set when the daemon refuses them", async () => {
    const questions = ["One?", "Two?"].map((text) => ({ kind: "text", text }));
    const answers = { answer: { text: "1" }, moreAnswers: [{ text: "2" }] };
    agentChatStore.getState().setPendingUiRequest(TAB, { id: "s", method: "input", title: "One?", questions });
    mocks.respond.mockRejectedValue(rpcError("INVALID_PARAMS"));
    await expect(submitYsQuestionSet(TAB, "s", answers)).rejects.toThrow("INVALID_PARAMS");
    expect(session()?.pendingUiRequest?.id).toBe("s");

    mocks.respond.mockResolvedValue({});
    await submitYsQuestionSet(TAB, "s", answers);
    expect(mocks.respond).toHaveBeenLastCalledWith({ sessionId: "s1", requestId: "s", ...answers });
    expect(session()?.pendingUiRequest).toBeNull();
  });
});
