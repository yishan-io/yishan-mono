// @vitest-environment jsdom

import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { getAgentChatBackend } from "./agentChatBackend";

const mocks = vi.hoisted(() => ({
  prompt: vi.fn(async () => ({ disposition: "started" })),
  rename: vi.fn(async () => ({})),
  respondUi: vi.fn(async () => ({})),
  getState: vi.fn(async () => ({ sessionFile: "/ys.jsonl" })),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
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
  agentSessionStore.getState().open({ workspaceId: "w", cwd: "/repo", sessionId: "ys" });
  agentChatStore.getState().initSession("ys", "ys");
  agentChatStore.getState().setSessionState("ys", "idle");
  agentChatStore.getState().setPendingUiRequest("ys", question);
});

afterEach(() => {
  agentSessionStore.setState(initialSessions, true);
  agentChatStore.setState(initialChats, true);
  vi.clearAllMocks();
});

describe("getAgentChatBackend", () => {
  it("sends a chat's operations to the Yishan agent", async () => {
    const images = [{ type: "image" as const, data: "AA", mimeType: "image/png" }];
    await getAgentChatBackend("ys").sendPrompt("ys", "hi", images);
    expect(mocks.prompt).toHaveBeenCalledWith({
      sessionId: "ys",
      text: "hi",
      images: [{ data: "AA", mimeType: "image/png" }],
      delivery: "auto",
    });

    await getAgentChatBackend("ys").rename("ys", "Two");
    expect(mocks.rename).toHaveBeenCalledWith({ sessionId: "ys", title: "Two" });

    expect(await getAgentChatBackend("ys").fetchFilePath("ys", "/repo")).toBe("/ys.jsonl");
  });

  it("answers a choice with the user's own text at once", async () => {
    await getAgentChatBackend("ys").respondWithCustomText("ys", "q1", "mine");
    expect(mocks.respondUi).toHaveBeenCalledWith({ sessionId: "ys", requestId: "q1", answer: { text: "mine" } });
    expect(agentChatStore.getState().sessionsByTabId.ys?.pendingUiAutoResponse).toBeNull();
  });
});
