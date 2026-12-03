import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { agentSessionStore } from "@renderer/domains/agent";
import { browserSessionStore } from "@renderer/domains/browser/state/browserSessionStore";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LaunchView } from "./LaunchView";

const initialTerminalSessionState = terminalSessionStore.getState();
const initialAgentSessionState = agentSessionStore.getState();
const initialBrowserSessionState = browserSessionStore.getState();

const mocks = vi.hoisted(() => ({
  openWorkspaceFileSearch: vi.fn(),
  createNewWhiteboard: vi.fn(),
  workspaces: [] as Array<{ id: string; status?: "active" | "closed" | "provisioning"; localPath?: string }>,
  progressByWorkspaceId: {} as Record<string, unknown>,
  fetchSessionHistory: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        "launch.title": "No tabs open",
        "launch.hint": "Select an action to get started.",
        "launch.actions.openAgentChat": "Agent Chat",
        "launch.actions.openTerminal": "Open terminal",
        "launch.actions.openBrowser": "Open browser tab",
        "launch.actions.openWhiteboard": "New whiteboard",
        "launch.actions.searchFiles": "Search files",
        "launch.recent.title": "Recent agent sessions",
        "launch.recent.defaultTitle": "Agent Chat",
        "launch.recent.now": "now",
        "terminal.title": "Terminal",
      };

      return translations[key] ?? key;
    },
  }),
}));

vi.mock("@renderer/transport/daemon", () => mockDaemonCalls(() => ({ "pi.listSessions": mocks.fetchSessionHistory })));

vi.mock("@renderer/domains/files", () => ({
  createNewWhiteboard: mocks.createNewWhiteboard,
  fileTreeStore: { getState: () => ({ requestFileSearch: mocks.openWorkspaceFileSearch }) },
}));

vi.mock("@renderer/domains/workspace", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/workspace")>();
  return {
    ...actual,
  };
});

vi.mock("@renderer/platform/platform", () => ({
  getRendererPlatform: () => "darwin",
}));

vi.mock("../../../../../shortcuts/shortcutDisplay", () => ({
  getShortcutDisplayLabelById: (id: string) => {
    if (id === "open-terminal") {
      return "⌘+T";
    }
    if (id === "open-file-search") {
      return "⌘+P";
    }
    if (id === "open-browser") {
      return "⌘+⇧+B";
    }

    return null;
  },
}));

vi.mock("../../../../../domains/workspace/state/workspaceCreateProgressStore", () => ({
  workspaceCreateProgressStore: (selector: (state: { progressByWorkspaceId: Record<string, unknown> }) => unknown) =>
    selector({ progressByWorkspaceId: mocks.progressByWorkspaceId }),
}));

vi.mock("../../../../../domains/workspace/state/workspaceLookups", async () =>
  (await import("../../../../../domains/workspace/state/workspaceLookups.testUtils")).createWorkspaceLookupsMock(
    () => mocks.workspaces as never,
  ),
);
vi.mock("@renderer/domains/agent/state/agentSettingsStore", () => ({
  agentSettingsStore: (selector: (state: { customCommandByAgentKind: Record<string, unknown> }) => unknown) =>
    selector({ customCommandByAgentKind: {} }),
}));

describe("LaunchView", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    terminalSessionStore.setState(initialTerminalSessionState, true);
    agentSessionStore.setState(initialAgentSessionState, true);
    browserSessionStore.setState(initialBrowserSessionState, true);
    mocks.workspaces = [];
    mocks.progressByWorkspaceId = {};
  });

  it("does not show the Start with Agent grid", () => {
    render(<LaunchView workspaceId="workspace-1" />);

    expect(screen.queryByText("Start with Agent")).toBeNull();
    expect(screen.queryByRole("button", { name: "Codex" })).toBeNull();
  });

  it("opens Agent Chat from the launch actions", () => {
    render(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Agent Chat" }));

    expect(Object.values(agentSessionStore.getState().sessions)).toMatchObject([
      { workspaceId: "workspace-1", title: "agentChat.title", cwd: "", view: "full", fresh: true, reveal: true },
    ]);
  });

  it("opens a recent agent session", async () => {
    mocks.workspaces = [{ id: "workspace-1", status: "active", localPath: "/tmp/project" }];
    mocks.fetchSessionHistory.mockResolvedValueOnce([
      { sessionId: "history-1", timestamp: new Date().toISOString(), previewText: "Review the implementation" },
    ]);

    render(<LaunchView workspaceId="workspace-1" />);

    expect(await screen.findByText("Recent agent sessions")).toBeTruthy();
    expect(mocks.fetchSessionHistory).toHaveBeenCalledWith({ cwd: "/tmp/project" });
    expect(screen.getByRole("button", { name: /Review the implementation/ })).toBeTruthy();
  });

  it("shows shortcut labels for launch actions", () => {
    render(<LaunchView workspaceId="workspace-1" />);

    expect(screen.getByText("⌘+T")).toBeTruthy();
    expect(screen.getByText("⌘+P")).toBeTruthy();
    expect(screen.getByText("⌘+⇧+B")).toBeTruthy();
  });

  it("runs launch actions when clicked", () => {
    render(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Open terminal" }));
    fireEvent.click(screen.getByRole("button", { name: "Open browser tab" }));
    fireEvent.click(screen.getByRole("button", { name: "Search files" }));

    expect(Object.values(terminalSessionStore.getState().sessions)).toMatchObject([
      { workspaceId: "workspace-1", title: "Terminal", reveal: true },
    ]);
    expect(Object.values(browserSessionStore.getState().sessions)).toMatchObject([
      { workspaceId: "workspace-1", url: "", reveal: true },
    ]);
    expect(mocks.openWorkspaceFileSearch).toHaveBeenCalledTimes(1);
  });

  it("creates a new whiteboard from the launch action", () => {
    mocks.createNewWhiteboard.mockResolvedValueOnce("whiteboard.excalidraw");
    render(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("button", { name: "New whiteboard" }));

    expect(mocks.createNewWhiteboard).toHaveBeenCalledWith("workspace-1");
  });

  it("does not show progress detail for active workspaces with stale progress entries", () => {
    mocks.workspaces = [{ id: "workspace-1", status: "active" }];
    mocks.progressByWorkspaceId = {
      "workspace-1": {
        workspaceId: "workspace-1",
        isComplete: false,
        updatedAt: "2026-07-01T00:00:00.000Z",
        steps: [{ id: "worktree", label: "Fetch & create worktree", status: "running" }],
      },
    };

    render(<LaunchView workspaceId="workspace-1" />);

    expect(screen.queryByText("You can follow setup progress here while the daemon finishes provisioning.")).toBeNull();
    expect(screen.getByRole("button", { name: "Open terminal" })).toBeTruthy();
  });
});
