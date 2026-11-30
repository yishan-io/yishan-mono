// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TerminalSessionSummary } from "../daemon/terminalWireTypes";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { restoreTerminalSessionsFromDaemon } from "./terminalRecovery";

const initialSessionState = terminalSessionStore.getState();
const sessions = () => terminalSessionStore.getState().sessions;

function seed(...ids: string[]) {
  seedWorkspaces(
    ids.map((id) => ({
      id,
      name: id,
      title: id,
      repoId: `repo-${id}`,
      sourceBranch: "main",
      branch: "main",
      summaryId: `summary-${id}`,
    })),
  );
}

function summary(overrides: Partial<TerminalSessionSummary> = {}): TerminalSessionSummary {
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

describe("restoreTerminalSessionsFromDaemon", () => {
  beforeEach(() => {
    terminalSessionStore.setState(initialSessionState, true);
    seed("workspace-1", "workspace-2");
  });

  afterEach(() => {
    terminalSessionStore.setState(initialSessionState, true);
  });

  it("restores running daemon sessions under their tab id without revealing them", async () => {
    await restoreTerminalSessionsFromDaemon(async () => [summary({ agentKind: "codex" })]);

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
    expect(sessions()["tab-1"]?.reveal).toBeFalsy();
  });

  it("generates an id for a daemon session started without a tab id and defaults the title", async () => {
    await restoreTerminalSessionsFromDaemon(async () => [summary({ tabId: undefined, title: " ", paneId: undefined })]);

    const restored = Object.values(sessions());
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ daemonSessionId: "daemon-1", title: "Terminal" });
    expect(restored[0]?.id).toBeTruthy();
  });

  it("skips daemon sessions the store already shows", async () => {
    terminalSessionStore
      .getState()
      .add({ id: "shown", workspaceId: "workspace-1", title: "Custom", daemonSessionId: "daemon-1" });

    await restoreTerminalSessionsFromDaemon(async () => [summary()]);

    expect(Object.keys(sessions())).toEqual(["shown"]);
    expect(sessions().shown?.title).toBe("Custom");
  });

  it("does not replace a session that already uses the tab id", async () => {
    terminalSessionStore.getState().add({ id: "tab-1", workspaceId: "workspace-1", title: "Opening" });

    await restoreTerminalSessionsFromDaemon(async () => [summary()]);

    expect(sessions()["tab-1"]).toEqual({ id: "tab-1", workspaceId: "workspace-1", title: "Opening" });
  });

  it("skips exited sessions and sessions of unknown workspaces", async () => {
    await restoreTerminalSessionsFromDaemon(async () => [
      summary({ sessionId: "exited", tabId: "tab-exited", status: "exited" }),
      summary({ sessionId: "other", tabId: "tab-other", workspaceId: "workspace-unknown" }),
      summary({ sessionId: "w2", tabId: "tab-w2", workspaceId: "workspace-2" }),
    ]);

    expect(Object.keys(sessions())).toEqual(["tab-w2"]);
  });

  it("does not list the daemon when no workspace is known", async () => {
    seedWorkspaces([]);
    const list = vi.fn(async () => [summary()]);

    await restoreTerminalSessionsFromDaemon(list);

    expect(list).not.toHaveBeenCalled();
    expect(Object.keys(sessions())).toHaveLength(0);
  });

  it("restores nothing when listing fails", async () => {
    await restoreTerminalSessionsFromDaemon(async () => {
      throw new Error("daemon down");
    });

    expect(Object.keys(sessions())).toHaveLength(0);
  });
});
