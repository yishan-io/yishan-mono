import { mockDaemonCalls } from "@renderer/rpc/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  closeAgentSession,
  continueAgentSession,
  openSubagentSession,
  releaseAgentSession,
  renameAgentSession,
} from "./agentSessionFlows";
import { type AgentSession, agentSessionStore } from "./state/agentSessionStore";

const mocks = vi.hoisted(() => ({
  stopPiSession: vi.fn(async () => {}),
  releasePiSession: vi.fn(),
  clearPiSessionHandle: vi.fn(),
  startAgentChatSession: vi.fn(async () => {}),
  renamePiSession: vi.fn(async () => ({ ok: true })),
  clearAgentStatusForSession: vi.fn(),
  enqueueWorkspaceErrorNotice: vi.fn(),
}));

vi.mock("./runtime/agentSessionRuntime", () => ({
  stopPiSession: mocks.stopPiSession,
  releasePiSession: mocks.releasePiSession,
  clearPiSessionHandle: mocks.clearPiSessionHandle,
}));
vi.mock("./commands/agentChatCommands", () => ({ startAgentChatSession: mocks.startAgentChatSession }));
vi.mock("@renderer/rpc", () => mockDaemonCalls(() => ({ "pi.rename": mocks.renamePiSession })));
vi.mock("./commands/agentSessionLifecycle", () => ({ clearAgentStatusForSession: mocks.clearAgentStatusForSession }));
vi.mock("@renderer/domains/workspace", () => ({ enqueueWorkspaceErrorNotice: mocks.enqueueWorkspaceErrorNotice }));

const initialState = agentSessionStore.getState();
const store = () => agentSessionStore.getState();

function addChat(id: string, overrides: Partial<AgentSession> = {}) {
  store().add({
    id,
    workspaceId: "w1",
    cwd: "/tmp",
    title: "Agent Chat",
    view: "full",
    status: "live",
    ...overrides,
  });
}

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});

afterEach(() => {
  agentSessionStore.setState(initialState, true);
  vi.clearAllMocks();
});

describe("closeAgentSession", () => {
  it("stops the Pi session, clears its agent status and removes the chat", () => {
    addChat("c1");
    store().setViewed("c1", true);

    closeAgentSession("c1");

    expect(mocks.stopPiSession).toHaveBeenCalledWith("c1");
    expect(mocks.releasePiSession).not.toHaveBeenCalled();
    expect(mocks.clearAgentStatusForSession).toHaveBeenCalledWith("c1");
    expect(store().sessions.c1).toBeUndefined();
    expect(store().viewedSessionIds).toEqual({});
  });

  it("does not mark a closed chat as ended", () => {
    addChat("c1");

    closeAgentSession("c1");

    expect(store().sessions.c1).toBeUndefined();
  });
});

describe("releaseAgentSession", () => {
  it("drops the renderer's hold without stopping the process", () => {
    addChat("c1");

    releaseAgentSession("c1");

    expect(mocks.releasePiSession).toHaveBeenCalledWith("c1");
    expect(mocks.stopPiSession).not.toHaveBeenCalled();
    expect(mocks.clearAgentStatusForSession).toHaveBeenCalledWith("c1");
    expect(store().sessions.c1).toBeUndefined();
  });
});

describe("continueAgentSession", () => {
  it("starts an ended chat again under its session id", async () => {
    addChat("c1", { status: "ended" });

    await continueAgentSession("c1");

    expect(mocks.clearPiSessionHandle).toHaveBeenCalledWith("c1");
    expect(store().sessions.c1?.status).toBe("live");
    expect(mocks.startAgentChatSession).toHaveBeenCalledWith("c1");
  });

  it("ignores a chat that has not ended", async () => {
    addChat("c1");

    await continueAgentSession("c1");

    expect(mocks.startAgentChatSession).not.toHaveBeenCalled();
  });
});

describe("renameAgentSession", () => {
  it("renames as the user: updates the title, marks it user-named and calls pi.rename", async () => {
    addChat("c1");

    await renameAgentSession("c1", " Release plan ", { byUser: true });

    expect(store().sessions.c1).toMatchObject({ title: "Release plan", userRenamed: true });
    expect(mocks.renamePiSession).toHaveBeenCalledWith({ sessionId: "c1", title: "Release plan" });
  });

  it("titles from the first prompt through pi.rename unless the user named the chat", async () => {
    addChat("c1");
    addChat("c2", { userRenamed: true, title: "Mine" });

    await renameAgentSession("c1", "Fix the build", { byUser: false });
    await renameAgentSession("c2", "Fix the build", { byUser: false });

    expect(store().sessions.c1).toMatchObject({ title: "Fix the build" });
    expect(store().sessions.c1?.userRenamed).toBeUndefined();
    expect(store().sessions.c2?.title).toBe("Mine");
    expect(mocks.renamePiSession).toHaveBeenCalledTimes(1);
    expect(mocks.renamePiSession).toHaveBeenCalledWith({ sessionId: "c1", title: "Fix the build" });
  });

  it("keeps the new title and tells the user when the daemon rejects a user rename", async () => {
    addChat("c1");
    mocks.renamePiSession.mockRejectedValueOnce(new Error("no such session"));

    await renameAgentSession("c1", "Plan", { byUser: true });

    expect(store().sessions.c1?.title).toBe("Plan");
    expect(mocks.enqueueWorkspaceErrorNotice).toHaveBeenCalledWith({
      title: "Failed to rename agent chat",
      message: "no such session",
    });
  });
});

describe("openSubagentSession", () => {
  it("opens a read-only view of the child session beside its parent's workspace and cwd", () => {
    addChat("parent", { workspaceId: "w7", cwd: "/work/w7" });

    const id = openSubagentSession({ parentSessionId: "parent", childSessionId: "child-1", title: "Builder" });

    expect(id).toBe("child-1");
    expect(store().sessions["child-1"]).toMatchObject({
      workspaceId: "w7",
      cwd: "/work/w7",
      title: "Builder",
      view: "subagent",
      parentSessionId: "parent",
      reveal: true,
    });
  });

  it("reveals the view that is already shown and keeps one view per session", () => {
    addChat("parent");
    openSubagentSession({ parentSessionId: "parent", childSessionId: "child-1", title: "Builder" });
    store().update("child-1", { reveal: false });

    openSubagentSession({ parentSessionId: "parent", childSessionId: "child-1", title: "Builder" });

    expect(Object.keys(store().sessions).sort()).toEqual(["child-1", "parent"]);
    expect(store().sessions["child-1"]?.reveal).toBe(true);
  });

  it("opens nothing when the parent chat is gone", () => {
    expect(
      openSubagentSession({ parentSessionId: "gone", childSessionId: "child-1", title: "Builder" }),
    ).toBeUndefined();
    expect(store().sessions).toEqual({});
  });
});
