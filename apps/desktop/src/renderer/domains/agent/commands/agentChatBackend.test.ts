import { afterEach, describe, expect, it, vi } from "vitest";
import { tabStore } from "../../workbench/state/tabStore";
import { getAgentChatBackend, getAgentChatRuntime, resolveAgentChatRuntime } from "./agentChatBackend";

const mocks = vi.hoisted(() => ({
  piSend: vi.fn(),
  piStart: vi.fn(),
  piRespond: vi.fn(),
  ysSend: vi.fn(),
  ysStart: vi.fn(),
  ysRespond: vi.fn(),
}));

vi.mock("./agentChatCommands", () => ({
  abortAgent: vi.fn(),
  compactAgent: vi.fn(),
  fetchAgentModels: vi.fn(),
  recoverAgentSessionAfterReconnect: vi.fn(),
  respondToAgentExtensionUiRequest: mocks.piRespond,
  restartAgentSessionForProvider: vi.fn(),
  sendAgentPrompt: mocks.piSend,
  startAgentChatSession: mocks.piStart,
}));

vi.mock("./ysChatCommands", () => ({
  abortYsRun: vi.fn(),
  compactYsSession: vi.fn(),
  recoverYsChatSession: vi.fn(),
  reloadYsModels: vi.fn(),
  respondToYsUiRequest: mocks.ysRespond,
  sendYsPrompt: mocks.ysSend,
  setYsModel: vi.fn(),
  setYsThinkingLevel: vi.fn(),
  startYsChatSession: mocks.ysStart,
}));

const initialTabState = tabStore.getState();

afterEach(() => {
  tabStore.setState(initialTabState, true);
  vi.clearAllMocks();
});

describe("agentChatBackend", () => {
  it("treats tabs without a runtime as pi", () => {
    expect(resolveAgentChatRuntime(undefined)).toBe("pi");
    expect(resolveAgentChatRuntime({})).toBe("pi");
    expect(resolveAgentChatRuntime({ runtime: "ys" })).toBe("ys");
    tabStore.setState({
      tabs: [
        { id: "old", workspaceId: "w", title: "t", pinned: false, kind: "agent-chat", data: { cwd: "/r" } },
        {
          id: "new",
          workspaceId: "w",
          title: "t",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/r", runtime: "ys" },
        },
      ],
    });
    expect(getAgentChatRuntime("old")).toBe("pi");
    expect(getAgentChatRuntime("new")).toBe("ys");
    expect(getAgentChatRuntime("missing")).toBe("pi");
  });

  it("sends pi tabs to the unchanged pi commands", async () => {
    const pi = getAgentChatBackend("pi");
    await pi.start({ tabId: "t", workspaceId: "w", cwd: "/r", sessionView: "full" });
    await pi.sendPrompt({ tabId: "t", sessionId: "s", message: "hi" });
    await pi.respondWithCustomText({ tabId: "t", sessionId: "s", requestId: "q", text: "mine" });
    expect(mocks.piStart).toHaveBeenCalledWith({ tabId: "t", workspaceId: "w", cwd: "/r", sessionView: "full" });
    expect(mocks.piSend).toHaveBeenCalledWith({ tabId: "t", sessionId: "s", message: "hi" });
    expect(mocks.piRespond).toHaveBeenCalledWith({
      tabId: "t",
      sessionId: "s",
      requestId: "q",
      value: "__ask_user_freeform__",
    });
    expect(mocks.ysStart).not.toHaveBeenCalled();
  });

  it("sends ys tabs to the ys commands", async () => {
    const ys = getAgentChatBackend("ys");
    await ys.start({ tabId: "t", workspaceId: "w", cwd: "/r", sessionView: "full", sessionId: "s" });
    await ys.sendPrompt({
      tabId: "t",
      sessionId: "s",
      message: "hi",
      images: [{ type: "image", data: "AA", mimeType: "image/png" }],
    });
    await ys.respondWithCustomText({ tabId: "t", sessionId: "s", requestId: "q", text: "mine" });
    expect(mocks.ysStart).toHaveBeenCalledWith({
      tabId: "t",
      workspaceId: "w",
      cwd: "/r",
      sessionId: "s",
      paneId: undefined,
    });
    expect(mocks.ysSend).toHaveBeenCalledWith({
      tabId: "t",
      sessionId: "s",
      message: "hi",
      images: [{ data: "AA", mimeType: "image/png" }],
    });
    expect(mocks.ysRespond).toHaveBeenCalledWith({
      tabId: "t",
      sessionId: "s",
      requestId: "q",
      response: { customText: "mine" },
    });
    expect(mocks.piStart).not.toHaveBeenCalled();
  });
});
