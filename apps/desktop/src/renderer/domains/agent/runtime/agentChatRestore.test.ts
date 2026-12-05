import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { AgentSessionActive, PiActiveSessionSummary } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentSessionStore } from "../state/agentSessionStore";
import { restoreAgentChatSessionsFromDaemon } from "./agentChatRestore";

const daemon = vi.hoisted(() => ({
  listPi: vi.fn<() => Promise<unknown>>(),
  listYs: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({ "pi.listActiveSessions": daemon.listPi, "agentSession.listActive": daemon.listYs })),
);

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

function summary(overrides: Partial<PiActiveSessionSummary> = {}): PiActiveSessionSummary {
  return { sessionId: "pi-1", tabId: "pi-1", workspaceId: "workspace-1", cwd: "/work/workspace-1", ...overrides };
}

async function restore(pi: PiActiveSessionSummary[], ys: AgentSessionActive[] = []) {
  daemon.listPi.mockResolvedValue(pi);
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

  it("restores live daemon sessions under their session id with the daemon's title, without revealing them", async () => {
    await restore([summary({ title: "Fix the build" })]);

    expect(sessions()).toEqual({
      "pi-1": {
        id: "pi-1",
        agent: "pi",
        workspaceId: "workspace-1",
        cwd: "/work/workspace-1",
        title: "Fix the build",
        view: "full",
        status: "live",
      },
    });
    expect(sessions()["pi-1"]?.shouldSelect).toBeFalsy();
    // A restored chat resumes: it is not a fresh chat.
    expect(sessions()["pi-1"]?.fresh).toBeUndefined();
  });

  it("defaults the title and falls back to the workspace directory for the cwd", async () => {
    await restore([summary({ title: "", cwd: "" })]);

    expect(sessions()["pi-1"]).toMatchObject({ title: "Agent Chat", cwd: "/work/workspace-1" });
  });

  it("skips sessions already shown and sessions of unknown workspaces", async () => {
    agentSessionStore.getState().add({
      id: "pi-1",
      workspaceId: "workspace-1",
      cwd: "/work/workspace-1",
      title: "Mine",
      view: "full",
      agent: "pi",
      status: "live",
    });

    await restore([
      summary({ title: "Daemon" }),
      summary({ sessionId: "pi-2", tabId: "pi-2", workspaceId: "gone" }),
      summary({ sessionId: "pi-3", tabId: "pi-3", workspaceId: "workspace-2", cwd: "/work/workspace-2" }),
    ]);

    expect(Object.keys(sessions()).sort()).toEqual(["pi-1", "pi-3"]);
    expect(sessions()["pi-1"]?.title).toBe("Mine");
  });

  it("restores nothing before workspaces are loaded or when the daemon listing fails", async () => {
    seedWorkspaces([]);
    await restore([summary()]);
    expect(sessions()).toEqual({});

    seed("workspace-1");
    daemon.listPi.mockRejectedValue(new Error("daemon unavailable"));
    daemon.listYs.mockRejectedValue(new Error("daemon unavailable"));
    await restoreAgentChatSessionsFromDaemon();
    expect(sessions()).toEqual({});
  });

  it("restores the Yishan agent's chats, without child sessions or scheduled runs, also when pi's list fails", async () => {
    daemon.listPi.mockRejectedValue(new Error("pi is not installed"));
    const chat = { sessionId: "ys-1", tabId: "ys-1", workspaceId: "workspace-1", cwd: "/work/workspace-1" };
    daemon.listYs.mockResolvedValue({
      sessions: [
        chat,
        { ...chat, sessionId: "ys-2", tabId: "ys-2", parentSessionId: "ys-1" },
        { ...chat, sessionId: "ys-3", tabId: "", scheduled: true },
      ],
    });

    await restoreAgentChatSessionsFromDaemon();

    expect(Object.values(sessions())).toMatchObject([{ id: "ys-1", agent: "ys", title: "Agent Chat" }]);
  });
});
