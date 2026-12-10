import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { agentSessionStore } from "@renderer/domains/agent";
import { browserSessionStore } from "@renderer/domains/browser/state/browserSessionStore";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LaunchView } from "./LaunchView";

const initialTerminalSessionState = terminalSessionStore.getState();
const initialAgentSessionState = agentSessionStore.getState();
const initialBrowserSessionState = browserSessionStore.getState();

const mocks = vi.hoisted(() => ({
  openWorkspaceFileSearch: vi.fn(),
  createNewWhiteboard: vi.fn(),
  workspaces: [] as Array<{ id: string; status?: "active" | "closed" | "provisioning"; localPath?: string }>,
  createStepsByWorkspaceId: {} as Record<string, unknown>,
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
        "common.time.now": "now",
        "terminal.title": "Terminal",
      };

      return translations[key] ?? key;
    },
  }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agent.listRecentSessions": mocks.fetchSessionHistory,
    "preferences.get": async () => ({ found: false }),
  })),
);

vi.mock("@renderer/domains/files", () => ({
  createNewWhiteboard: mocks.createNewWhiteboard,
  quickOpenStore: { getState: () => ({ open: mocks.openWorkspaceFileSearch }) },
}));

vi.mock("@renderer/platform/platform", () => ({
  getRendererPlatform: () => "darwin",
}));

vi.mock("../../../../../shortcuts/shortcutDisplay", () => ({
  getShortcutDisplayLabelById: (id: string) => {
    if (id === "open-terminal") {
      return "⌘T";
    }
    if (id === "open-file-search") {
      return "⌘P";
    }
    if (id === "open-browser") {
      return "⇧⌘B";
    }

    return null;
  },
}));

vi.mock("../../../../../domains/workspace/state/workspaceStore", () => ({
  workspaceStore: (selector: (state: { createStepsByWorkspaceId: Record<string, unknown> }) => unknown) =>
    selector({ createStepsByWorkspaceId: mocks.createStepsByWorkspaceId }),
}));

vi.mock("../../../../../domains/workspace/queries/workspaceLookups", async () =>
  (await import("../../../../../domains/workspace/queries/lookupsMock.testUtils")).createWorkspaceLookupsMock(
    () => mocks.workspaces as never,
  ),
);

describe("LaunchView", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    terminalSessionStore.setState(initialTerminalSessionState, true);
    agentSessionStore.setState(initialAgentSessionState, true);
    browserSessionStore.setState(initialBrowserSessionState, true);
    mocks.workspaces = [];
    mocks.createStepsByWorkspaceId = {};
  });

  it("does not show the Start with Agent grid", () => {
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    expect(screen.queryByText("Start with Agent")).toBeNull();
    expect(screen.queryByRole("button", { name: "Codex" })).toBeNull();
  });

  it("opens Agent Chat from the launch actions", () => {
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Agent Chat" }));

    expect(Object.values(agentSessionStore.getState().sessions)).toMatchObject([
      { workspaceId: "workspace-1", title: "agentChat.title", cwd: "", view: "full", fresh: true, shouldSelect: true },
    ]);
  });

  it("opens Claude Code as a chat by default", async () => {
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("button", { name: "launch.actions.openClaudeCode" }));

    await waitFor(() =>
      expect(Object.values(agentSessionStore.getState().sessions)).toMatchObject([
        { workspaceId: "workspace-1", title: "agentChat.claude.title", agent: "claude" },
      ]),
    );
  });

  it("opens a recent agent session", async () => {
    mocks.workspaces = [{ id: "workspace-1", status: "active", localPath: "/tmp/project" }];
    mocks.fetchSessionHistory.mockResolvedValueOnce({
      sessions: [
        {
          agentKind: "ys",
          sessionId: "history-1",
          timestamp: Date.now(),
          previewText: "Review the implementation",
          cwd: "/tmp/project",
        },
      ],
    });

    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    expect(await screen.findByText("Recent agent sessions")).toBeTruthy();
    expect(mocks.fetchSessionHistory).toHaveBeenCalledWith({ cwd: "/tmp/project", limit: 10 });
    expect(await screen.findByRole("button", { name: /Review the implementation/ })).toBeTruthy();
  });

  it("shows shortcut labels for launch actions", () => {
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    const shortcuts = Array.from(document.querySelectorAll("kbd"), (kbd) => kbd.textContent);

    expect(shortcuts).toEqual(expect.arrayContaining(["⌘T", "⌘P", "⇧⌘B"]));
  });

  it("runs launch actions when clicked", () => {
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Open terminal" }));
    fireEvent.click(screen.getByRole("button", { name: "Open browser tab" }));
    fireEvent.click(screen.getByRole("button", { name: "Search files" }));

    expect(Object.values(terminalSessionStore.getState().sessions)).toMatchObject([
      { workspaceId: "workspace-1", title: "Terminal", shouldSelect: true },
    ]);
    expect(Object.values(browserSessionStore.getState().sessions)).toMatchObject([
      { workspaceId: "workspace-1", url: "", shouldSelect: true },
    ]);
    expect(mocks.openWorkspaceFileSearch).toHaveBeenCalledTimes(1);
  });

  it("creates a new whiteboard from the launch action", () => {
    mocks.createNewWhiteboard.mockResolvedValueOnce("whiteboard.excalidraw");
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("button", { name: "New whiteboard" }));

    expect(mocks.createNewWhiteboard).toHaveBeenCalledWith("workspace-1");
  });

  it("does not show progress detail for active workspaces with stale progress entries", () => {
    mocks.workspaces = [{ id: "workspace-1", status: "active" }];
    mocks.createStepsByWorkspaceId = {
      "workspace-1": [{ id: "worktree", label: "Fetch & create worktree", status: "running" }],
    };

    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    expect(screen.queryByText("You can follow setup progress here while the daemon finishes provisioning.")).toBeNull();
    expect(screen.getByRole("button", { name: "Open terminal" })).toBeTruthy();
  });
});
