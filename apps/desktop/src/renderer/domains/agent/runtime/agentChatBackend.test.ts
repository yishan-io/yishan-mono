// @vitest-environment jsdom

import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { getAgentChatBackend } from "./agentChatBackend";

const mocks = vi.hoisted(() => ({
  piSend: vi.fn(async () => ({})),
  piRename: vi.fn(async () => ({})),
  piSessionFile: vi.fn(async () => ({ filePath: "/pi.jsonl" })),
  prompt: vi.fn(async () => ({ disposition: "started" })),
  rename: vi.fn(async () => ({})),
  respondUi: vi.fn(async () => ({})),
  getState: vi.fn(async () => ({ sessionFile: "/ys.jsonl" })),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "pi.send": mocks.piSend,
    "pi.rename": mocks.piRename,
    "pi.getSessionFile": mocks.piSessionFile,
    "agentSession.prompt": mocks.prompt,
    "agentSession.rename": mocks.rename,
    "agentSession.respondUi": mocks.respondUi,
    "agentSession.getState": mocks.getState,
  })),
);

const initialSessions = agentSessionStore.getState();
const initialChats = agentChatStore.getState();
const question = {
  id: "q1",
  method: "select" as const,
  title: "Which?",
  options: [{ value: "a", label: "a" }],
  allowFreeform: true,
};

beforeEach(() => {
  for (const agent of ["pi", "ys"] as const) {
    agentSessionStore.getState().open({ workspaceId: "w", cwd: "/repo", sessionId: agent, agent });
    agentChatStore.getState().initSession(agent, agent);
    agentChatStore.getState().setSessionState(agent, "idle");
    agentChatStore.getState().setPendingUiRequest(agent, question);
  }
});

afterEach(() => {
  agentSessionStore.setState(initialSessions, true);
  agentChatStore.setState(initialChats, true);
  vi.clearAllMocks();
});

describe("getAgentChatBackend", () => {
  it("sends a chat's operations to its agent", async () => {
    const images = [{ type: "image" as const, data: "AA", mimeType: "image/png" }];
    await getAgentChatBackend("pi").sendPrompt("pi", "hi", images);
    expect(mocks.piSend).toHaveBeenCalledWith({
      sessionId: "pi",
      command: expect.objectContaining({ type: "prompt", message: "hi", images }),
    });
    await getAgentChatBackend("ys").sendPrompt("ys", "hi", images);
    expect(mocks.prompt).toHaveBeenCalledWith({
      sessionId: "ys",
      text: "hi",
      images: [{ data: "AA", mimeType: "image/png" }],
      delivery: "auto",
    });

    await getAgentChatBackend("pi").rename("pi", "One");
    expect(mocks.piRename).toHaveBeenCalledWith({ sessionId: "pi", title: "One" });
    await getAgentChatBackend("ys").rename("ys", "Two");
    expect(mocks.rename).toHaveBeenCalledWith({ sessionId: "ys", title: "Two" });

    expect(await getAgentChatBackend("pi").fetchFilePath("pi", "/repo")).toBe("/pi.jsonl");
    expect(await getAgentChatBackend("ys").fetchFilePath("ys", "/repo")).toBe("/ys.jsonl");
  });

  it("answers a choice with the user's own text: pi in a second request, the Yishan agent at once", async () => {
    await getAgentChatBackend("pi").respondWithCustomText("pi", "q1", "mine");
    expect(mocks.piSend).toHaveBeenCalledWith({
      sessionId: "pi",
      command: { type: "extension_ui_response", id: "q1", value: "__ask_user_freeform__" },
    });
    expect(agentChatStore.getState().sessionsByTabId.pi?.pendingUiAutoResponse?.value).toBe("mine");

    await getAgentChatBackend("ys").respondWithCustomText("ys", "q1", "mine");
    expect(mocks.respondUi).toHaveBeenCalledWith({ sessionId: "ys", requestId: "q1", answer: { text: "mine" } });
    expect(agentChatStore.getState().sessionsByTabId.ys?.pendingUiAutoResponse).toBeNull();
  });
});
