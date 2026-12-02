// @vitest-environment jsdom

import type { TerminalSessionLifecycleEvent } from "@renderer/domains/terminal";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { TerminalSettingsView } from "./TerminalSettingsView";

const mocked = vi.hoisted(() => {
  let sessionLifecycleListener: ((event: TerminalSessionLifecycleEvent) => void) | undefined;
  return {
    closeTerminalSession: vi.fn(),
    listTerminalSessions: vi.fn(),
    subscribeTerminalSessions: vi.fn(async (input: { onData: (event: TerminalSessionLifecycleEvent) => void }) => {
      sessionLifecycleListener = input.onData;
      return {
        unsubscribe: vi.fn(),
      };
    }),
    emitLifecycleEvent: (event: TerminalSessionLifecycleEvent) => {
      sessionLifecycleListener?.(event);
    },
  };
});

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/rpc", async () => {
  const { mockDaemonCalls } = await import("@renderer/rpc/daemonCallMock.testUtils");
  return mockDaemonCalls({ "terminal.listSessions": mocked.listTerminalSessions });
});

vi.mock("../../daemon/daemonTerminalClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../daemon/daemonTerminalClient")>();
  return {
    ...actual,
    closeDaemonTerminalSession: mocked.closeTerminalSession,
    subscribeTerminalSessions: (handlers: object) => mocked.subscribeTerminalSessions(handlers as never),
  };
});

const initialSessionState = terminalSessionStore.getState();

describe("TerminalSettingsView", () => {
  beforeEach(() => {
    mocked.closeTerminalSession.mockReset();
    mocked.listTerminalSessions.mockReset();
    mocked.subscribeTerminalSessions.mockClear();
    terminalSessionStore.setState(initialSessionState, true);
  });

  afterEach(() => {
    cleanup();
    terminalSessionStore.setState(initialSessionState, true);
    vi.clearAllMocks();
  });

  it("loads sessions and allows killing a running terminal", async () => {
    terminalSessionStore
      .getState()
      .add({ id: "terminal-tab-1", workspaceId: "workspace-1", title: "Terminal", daemonSessionId: "term_1" });
    workspaceSelectionStore.setState({
      activeWorkspaceId: "workspace-1",
    });
    mocked.listTerminalSessions.mockResolvedValue([
      {
        sessionId: "term_1",
        workspaceId: "workspace-1",
        cwd: "/tmp/repo",
        pid: 12345,
        cols: 120,
        rows: 36,
        status: "running",
        exitCode: null,
        signalCode: null,
      },
    ]);
    mocked.closeTerminalSession.mockResolvedValue(undefined);

    render(<TerminalSettingsView />);

    await waitFor(() => {
      expect(screen.getByText("term_1")).toBeTruthy();
    });
    expect(screen.getByText("settings.terminal.unknownWorkspace")).toBeTruthy();
    expect(screen.getAllByText("settings.terminal.unknownRepo").length).toBeGreaterThan(0);
    expect(screen.getByText("12345")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "settings.terminal.actions.kill" }));

    await waitFor(() => {
      expect(mocked.closeTerminalSession).toHaveBeenCalledWith({ sessionId: "term_1" });
    });
    await waitFor(() => {
      expect(screen.queryByText("term_1")).toBeNull();
      expect(screen.getByText("settings.terminal.empty")).toBeTruthy();
    });
    expect(terminalSessionStore.getState().sessions["terminal-tab-1"]).toBeUndefined();
  });

  it("removes exited sessions from the list on lifecycle updates", async () => {
    mocked.listTerminalSessions.mockResolvedValue([
      {
        sessionId: "term_1",
        workspaceId: "",
        pid: 12345,
        status: "running",
      },
    ]);

    render(<TerminalSettingsView />);

    await waitFor(() => {
      expect(mocked.listTerminalSessions).toHaveBeenCalledWith({});
      expect(screen.getByText("term_1")).toBeTruthy();
    });

    mocked.emitLifecycleEvent({
      type: "session.exited",
      session: {
        sessionId: "term_1",
        workspaceId: "",
        pid: 12345,
        status: "exited",
      },
    });

    await waitFor(() => {
      expect(screen.queryByText("term_1")).toBeNull();
      expect(screen.getByText("settings.terminal.empty")).toBeTruthy();
    });
  });
});
