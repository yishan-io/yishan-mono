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
  setPermissionMode: vi.fn(async ({ mode }: { mode: string }) => ({ mode })),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.prompt": mocks.prompt,
    "agentSession.rename": mocks.rename,
    "agentSession.respondUi": mocks.respondUi,
    "agentSession.getState": mocks.getState,
    "agentSession.setPermissionMode": mocks.setPermissionMode,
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

describe("getAgentChatBackend for a Claude Code chat", () => {
  beforeEach(() => {
    const id = agentSessionStore.getState().open({ workspaceId: "w", cwd: "/repo", agent: "claude" });
    agentChatStore.getState().initSession(id, id);
    agentChatStore.getState().setSessionState(id, "idle");
  });

  const claudeId = () =>
    Object.values(agentSessionStore.getState().sessions).find((session) => session.agent === "claude")?.id ?? "";

  it("sends prompts through the shared session protocol", async () => {
    const id = claudeId();
    await getAgentChatBackend(id).sendPrompt(id, "hi", []);
    expect(mocks.prompt).toHaveBeenCalledWith({ sessionId: id, text: "hi", delivery: "auto" });
  });

  it("keeps the name local and refuses the controls Claude keeps itself", async () => {
    const id = claudeId();
    await getAgentChatBackend(id).rename(id, "Named");
    expect(mocks.rename).not.toHaveBeenCalled();
    await expect(getAgentChatBackend(id).setModel(id, "anthropic", "opus")).rejects.toThrow();
    await expect(getAgentChatBackend(id).compact(id)).rejects.toThrow();
  });

  it("switches the permission mode and shows the mode Claude reports", async () => {
    const id = claudeId();
    await getAgentChatBackend(id).setPermissionMode(id, "plan");
    expect(mocks.setPermissionMode).toHaveBeenCalledWith({ sessionId: id, mode: "plan" });
    expect(agentChatStore.getState().sessionsByTabId[id]?.permissionMode).toBe("plan");
  });

  it("offers no permission mode to the Yishan agent", async () => {
    await expect(getAgentChatBackend("ys").setPermissionMode("ys", "plan")).rejects.toThrow();
    expect(mocks.setPermissionMode).not.toHaveBeenCalled();
  });
});
