// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DaemonEventPayload } from "../../../../shared/contracts/daemonEvents";
import {
  __resetExplicitlyClosedTerminalTabIdsForTests,
  recordExplicitlyClosedTerminalTabId,
} from "../runtime/terminalCloseTombstones";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { reconcileTerminalSessionChanged } from "./terminalSessionTabReconciler";

const agentMocks = vi.hoisted(() => ({ clearAgentStatusForSession: vi.fn() }));

vi.mock("../../agent/commands/agentSessionLifecycle", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../agent/commands/agentSessionLifecycle")>()),
  clearAgentStatusForSession: agentMocks.clearAgentStatusForSession,
}));

type TerminalSessionChangedPayload = DaemonEventPayload<"terminal.session.changed">;

const initialSessionState = terminalSessionStore.getState();

function seededWorkspace(workspaceId = "workspace-1") {
  seedWorkspaces([
    {
      id: workspaceId,
      name: "Workspace 1",
      title: "Workspace 1",
      repoId: "repo-1",
      sourceBranch: "main",
      branch: "main",
      summaryId: "summary-1",
    },
  ]);
}

function createPayload(overrides: Partial<TerminalSessionChangedPayload> = {}): TerminalSessionChangedPayload {
  return {
    action: "created",
    sessionId: "term-1",
    workspaceId: "workspace-1",
    tabId: "tab-1",
    paneId: "pane-tab-1",
    pid: 1234,
    status: "running",
    ...overrides,
  };
}

const sessions = () => terminalSessionStore.getState().sessions;

afterEach(() => {
  terminalSessionStore.setState(initialSessionState, true);
  __resetExplicitlyClosedTerminalTabIdsForTests();
  vi.clearAllMocks();
});

describe("terminalSessionTabReconciler", () => {
  it("adds a revealed session when a created session started elsewhere has no matching session", () => {
    seededWorkspace();

    reconcileTerminalSessionChanged(createPayload({ title: "zsh", agentKind: "codex" }), {});

    expect(Object.values(sessions())).toEqual([
      {
        id: "tab-1",
        workspaceId: "workspace-1",
        daemonSessionId: "term-1",
        paneId: "pane-tab-1",
        title: "zsh",
        agentKind: "codex",
        reveal: true,
      },
    ]);
    expect(agentMocks.clearAgentStatusForSession).not.toHaveBeenCalled();
  });

  it("does not add a session when the workspace is unknown", () => {
    reconcileTerminalSessionChanged(createPayload({ workspaceId: "workspace-unknown" }), {});

    expect(Object.keys(sessions())).toHaveLength(0);
  });

  it("sets the daemon session id on an existing session of the requested tab id without duplicating", () => {
    seededWorkspace();
    terminalSessionStore.getState().add({ id: "tab-9", workspaceId: "workspace-1", title: "Terminal" });

    reconcileTerminalSessionChanged(createPayload({ tabId: "tab-9", sessionId: "term-9" }), {});

    expect(Object.keys(sessions())).toEqual(["tab-9"]);
    expect(sessions()["tab-9"]).toMatchObject({ daemonSessionId: "term-9", title: "Terminal" });
  });

  it("replaces a stale daemon session id when a created event for the same tab names another one", () => {
    seededWorkspace();
    terminalSessionStore
      .getState()
      .add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal", daemonSessionId: "term-old" });

    reconcileTerminalSessionChanged(createPayload({ sessionId: "term-new" }), {});

    expect(sessions()["tab-1"]?.daemonSessionId).toBe("term-new");
  });

  it("applies non-empty title and agent kind to a known daemon session and ignores empty ones", () => {
    seededWorkspace();
    terminalSessionStore.getState().add({
      id: "tab-1",
      workspaceId: "workspace-1",
      daemonSessionId: "term-1",
      title: "Custom",
      agentKind: "claude",
    });

    reconcileTerminalSessionChanged(createPayload({ title: "  ", agentKind: "" }), {});
    expect(sessions()["tab-1"]).toMatchObject({ title: "Custom", agentKind: "claude" });

    reconcileTerminalSessionChanged(createPayload({ title: "New title", agentKind: "codex" }), {});
    expect(sessions()["tab-1"]).toMatchObject({ title: "New title", agentKind: "codex" });
  });

  it("closes an orphan session when the requested tab was explicitly closed locally", async () => {
    seededWorkspace();
    const closeTerminalSession = vi.fn(async () => undefined);
    recordExplicitlyClosedTerminalTabId("tab-closed");

    reconcileTerminalSessionChanged(createPayload({ tabId: "tab-closed", sessionId: "orphan-1" }), {
      closeTerminalSession,
    });

    expect(closeTerminalSession).toHaveBeenCalledWith("orphan-1");
    expect(Object.keys(sessions())).toHaveLength(0);
  });

  it("ends the correlated session and clears agent status on destroy", () => {
    seededWorkspace();
    terminalSessionStore
      .getState()
      .add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal", daemonSessionId: "term-1" });

    reconcileTerminalSessionChanged(createPayload({ action: "destroyed" }), {});

    expect(Object.keys(sessions())).toHaveLength(0);
    expect(agentMocks.clearAgentStatusForSession).toHaveBeenCalledWith("tab-1");
  });

  it("does nothing on destroy when no session matches", () => {
    seededWorkspace();

    reconcileTerminalSessionChanged(createPayload({ action: "destroyed" }), {});

    expect(Object.keys(sessions())).toHaveLength(0);
    expect(agentMocks.clearAgentStatusForSession).not.toHaveBeenCalled();
  });
});
