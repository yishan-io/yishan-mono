// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { SessionSummary } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { loadTerminalSessions } from "./daemonSessions";

const list = vi.hoisted(() => vi.fn());

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "terminal.listSessions": list });
});

const initialSessionState = terminalSessionStore.getState();
const sessions = () => terminalSessionStore.getState().sessions;

function seed(...ids: string[]) {
  seedWorkspaces(
    ids.map((id) => ({
      id,
      name: id,
      title: id,
      projectId: `repo-${id}`,
      sourceBranch: "main",
      branch: "main",
    })),
  );
}

function summary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    sessionId: "daemon-1",
    workspaceId: "workspace-1",
    tabId: "tab-1",
    paneId: "pane-tab-1",
    title: "zsh",
    pid: 1,
    status: "running",
    ...overrides,
  };
}

describe("loadTerminalSessions", () => {
  beforeEach(() => {
    terminalSessionStore.setState(initialSessionState, true);
    list.mockReset();
    seed("workspace-1", "workspace-2");
  });

  afterEach(() => {
    terminalSessionStore.setState(initialSessionState, true);
  });

  it("restores running daemon sessions under their tab id without revealing them", async () => {
    list.mockResolvedValue([summary({ agentKind: "codex" })]);
    await loadTerminalSessions();

    expect(sessions()).toEqual({
      "tab-1": {
        id: "tab-1",
        workspaceId: "workspace-1",
        daemonSessionId: "daemon-1",
        paneId: "pane-tab-1",
        title: "zsh",
        agentKind: "codex",
      },
    });
    expect(sessions()["tab-1"]?.shouldSelect).toBeFalsy();
  });

  it("generates an id for a daemon session started without a tab id and defaults the title", async () => {
    list.mockResolvedValue([summary({ tabId: undefined, title: " ", paneId: undefined })]);
    await loadTerminalSessions();

    const restored = Object.values(sessions());
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ daemonSessionId: "daemon-1", title: "Terminal" });
    expect(restored[0]?.id).toBeTruthy();
  });

  it("skips daemon sessions the store already shows", async () => {
    terminalSessionStore
      .getState()
      .add({ id: "shown", workspaceId: "workspace-1", title: "Custom", daemonSessionId: "daemon-1" });

    list.mockResolvedValue([summary()]);
    await loadTerminalSessions();

    expect(Object.keys(sessions())).toEqual(["shown"]);
    expect(sessions().shown?.title).toBe("Custom");
  });

  it("does not replace a session that already uses the tab id", async () => {
    terminalSessionStore.getState().add({ id: "tab-1", workspaceId: "workspace-1", title: "Opening" });

    list.mockResolvedValue([summary()]);
    await loadTerminalSessions();

    expect(sessions()["tab-1"]).toEqual({ id: "tab-1", workspaceId: "workspace-1", title: "Opening" });
  });

  it("skips exited sessions and sessions of unknown workspaces", async () => {
    list.mockResolvedValue([
      summary({ sessionId: "exited", tabId: "tab-exited", status: "exited" }),
      summary({ sessionId: "other", tabId: "tab-other", workspaceId: "workspace-unknown" }),
      summary({ sessionId: "w2", tabId: "tab-w2", workspaceId: "workspace-2" }),
    ]);
    await loadTerminalSessions();

    expect(Object.keys(sessions())).toEqual(["tab-w2"]);
  });

  it("does not list the daemon when no workspace is known", async () => {
    seedWorkspaces([]);

    await loadTerminalSessions();

    expect(list).not.toHaveBeenCalled();
    expect(Object.keys(sessions())).toHaveLength(0);
  });

  it("removes sessions the daemon no longer runs, and keeps one that is being started", async () => {
    const { add } = terminalSessionStore.getState();
    add({ id: "ended", workspaceId: "workspace-1", title: "Ended", daemonSessionId: "daemon-ended" });
    add({ id: "exited", workspaceId: "workspace-1", title: "Exited", daemonSessionId: "daemon-exited" });
    add({ id: "starting", workspaceId: "workspace-1", title: "Starting" });
    add({ id: "tab-1", workspaceId: "workspace-1", title: "Running", daemonSessionId: "daemon-1" });

    list.mockResolvedValue([summary(), summary({ sessionId: "daemon-exited", status: "exited" })]);
    await loadTerminalSessions();

    expect(Object.keys(sessions())).toEqual(["starting", "tab-1"]);
  });

  it("keeps a session that was started after the listing was asked for", async () => {
    const { add, update } = terminalSessionStore.getState();
    add({ id: "starting", workspaceId: "workspace-1", title: "Starting" });
    list.mockImplementation(async () => {
      update("starting", { daemonSessionId: "daemon-new" });
      return [];
    });
    await loadTerminalSessions();

    expect(Object.keys(sessions())).toEqual(["starting"]);
  });

  it("keeps the shown sessions when listing fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    terminalSessionStore
      .getState()
      .add({ id: "tab-1", workspaceId: "workspace-1", title: "Shown", daemonSessionId: "daemon-1" });
    list.mockRejectedValue(new Error("daemon down"));
    await loadTerminalSessions();

    expect(Object.keys(sessions())).toEqual(["tab-1"]);
  });

  it("restores nothing when listing fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    list.mockRejectedValue(new Error("daemon down"));
    await loadTerminalSessions();

    expect(Object.keys(sessions())).toHaveLength(0);
  });
});
