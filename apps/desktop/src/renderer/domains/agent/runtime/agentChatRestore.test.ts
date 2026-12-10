import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { AgentSessionActive } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentSessionStore } from "../state/agentSessionStore";
import { restoreAgentChatSessionsFromDaemon } from "./agentChatRestore";

const daemon = vi.hoisted(() => ({
  listYs: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@renderer/transport/daemon", () => mockDaemonCalls(() => ({ "agentSession.listActive": daemon.listYs })));

const initialSessionState = agentSessionStore.getState();
const sessions = () => agentSessionStore.getState().sessions;

function seed(...ids: string[]) {
  seedWorkspaces(
    ids.map((id) => ({
      id,
      name: id,
      title: id,
      projectId: `repo-${id}`,
      sourceBranch: "main",
      branch: "main",
      localPath: `/work/${id}`,
    })),
  );
}

function summary(overrides: Partial<AgentSessionActive> = {}): AgentSessionActive {
  return {
    sessionId: "chat-1",
    agent: "ys",
    tabId: "chat-1",
    workspaceId: "workspace-1",
    cwd: "/work/workspace-1",
    status: "idle",
    ...overrides,
  };
}

async function restore(ys: AgentSessionActive[]) {
  daemon.listYs.mockResolvedValue({ sessions: ys });
  await restoreAgentChatSessionsFromDaemon();
}

describe("restoreAgentChatSessionsFromDaemon", () => {
  beforeEach(() => {
    agentSessionStore.setState(initialSessionState, true);
    seed("workspace-1", "workspace-2");
  });

  afterEach(() => {
    agentSessionStore.setState(initialSessionState, true);
    seedWorkspaces([]);
  });

  it("restores live daemon sessions under their session id, without revealing them", async () => {
    await restore([summary()]);

    expect(sessions()).toEqual({
      "chat-1": {
        id: "chat-1",
        workspaceId: "workspace-1",
        cwd: "/work/workspace-1",
        title: "Agent Chat",
        view: "full",
        status: "live",
      },
    });
    expect(sessions()["chat-1"]?.shouldSelect).toBeFalsy();
    // A restored chat resumes: it is not a fresh chat.
    expect(sessions()["chat-1"]?.fresh).toBeUndefined();
  });

  it("falls back to the workspace directory for the cwd", async () => {
    await restore([summary({ cwd: "" })]);

    expect(sessions()["chat-1"]).toMatchObject({ title: "Agent Chat", cwd: "/work/workspace-1" });
  });

  it("skips sessions already shown and sessions of unknown workspaces", async () => {
    agentSessionStore.getState().add({
      id: "chat-1",
      workspaceId: "workspace-1",
      cwd: "/work/workspace-1",
      title: "Mine",
      view: "full",
      status: "live",
    });

    await restore([
      summary(),
      summary({ sessionId: "chat-2", tabId: "chat-2", workspaceId: "gone" }),
      summary({ sessionId: "chat-3", tabId: "chat-3", workspaceId: "workspace-2", cwd: "/work/workspace-2" }),
    ]);

    expect(Object.keys(sessions()).sort()).toEqual(["chat-1", "chat-3"]);
    expect(sessions()["chat-1"]?.title).toBe("Mine");
  });

  it("restores nothing before workspaces are loaded or when the daemon listing fails", async () => {
    seedWorkspaces([]);
    await restore([summary()]);
    expect(sessions()).toEqual({});

    seed("workspace-1");
    daemon.listYs.mockRejectedValue(new Error("daemon unavailable"));
    await restoreAgentChatSessionsFromDaemon();
    expect(sessions()).toEqual({});
  });

  it("restores chats without child sessions or scheduled runs", async () => {
    const chat = { sessionId: "ys-1", tabId: "ys-1", workspaceId: "workspace-1", cwd: "/work/workspace-1" };
    daemon.listYs.mockResolvedValue({
      sessions: [
        chat,
        { ...chat, sessionId: "ys-2", tabId: "ys-2", parentSessionId: "ys-1" },
        { ...chat, sessionId: "ys-3", tabId: "", scheduled: true },
      ],
    });

    await restoreAgentChatSessionsFromDaemon();

    expect(Object.values(sessions())).toMatchObject([{ id: "ys-1", title: "Agent Chat" }]);
  });
});
