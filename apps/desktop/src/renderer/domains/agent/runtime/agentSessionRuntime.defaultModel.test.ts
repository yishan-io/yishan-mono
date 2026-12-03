import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatPreference } from "../queries/chatPreference";
import { agentChatStore } from "../state/agentChatStore";
import { clearPiSessionHandle, ensurePiSession } from "./agentSessionRuntime";

const initialAgentChatStoreState = agentChatStore.getState();

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  getPreference: vi.fn(),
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

vi.mock("../subscriptions/agentChatEventRouter", () => ({
  ensureAgentChatEventRouterReady: vi.fn(() => Promise.resolve()),
  registerAgentChatEventRouter: vi.fn(() => () => {}),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "preferences.get": mocks.getPreference,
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
  mocks.stop.mockReset();
  rendererQueryClient.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
describe("desktop default model startup", () => {
  it("starts a fresh chat with the stored default model", async () => {
    const defaultModel = { provider: "openrouter", modelId: "anthropic/claude-sonnet-4" };
    mocks.getPreference.mockResolvedValue({ found: true, value: { defaultModel } });
    mocks.start.mockResolvedValue({ sessionId: "generated-session-id" });

    await ensurePiSession({ sessionId: "default-fresh", workspaceId: "ws", cwd: "/tmp", fresh: true });

    expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining(defaultModel));
    clearPiSessionHandle("default-fresh");
  });

  it.each([false, true])("does not override native defaults or history (default model set: %s)", async (hasDefault) => {
    seedPreference(chatPreference, { defaultModel: hasDefault ? { provider: "openai", modelId: "gpt-5" } : undefined });
    // A history session is not running: attach reports not found, then start resumes it.
    mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
    mocks.start.mockResolvedValue({ sessionId: "history-session" });
    await ensurePiSession({ sessionId: "history-session", workspaceId: "ws", cwd: "/tmp" });
    const input = mocks.start.mock.calls[0]?.[0];
    expect(input).not.toHaveProperty("provider");
    expect(input).not.toHaveProperty("modelId");
    expect(input.resume).toBeUndefined();
    clearPiSessionHandle("history-session");
  });
});
