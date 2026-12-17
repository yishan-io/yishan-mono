import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { agentSessionStore } from "@renderer/domains/agent";
import { browserSessionStore } from "@renderer/domains/browser/state/browserSessionStore";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { cleanup, fireEvent, screen } from "@testing-library/react";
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
  currentBranch: "",
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        "launch.start.heading": "Where shall we start?",
        "launch.start.message": "Message",
        "launch.start.yishanAgent": "Yishan agent",
        "launch.start.claudeCode": "Claude Code",
        "agentChat.composer.submit": "Send",
        "launch.quick.terminal": "Open terminal",
        "launch.quick.browser": "Open browser tab",
        "launch.quick.whiteboard": "New whiteboard",
        "launch.quick.searchFiles": "Search files",
        "launch.recent.title": "Recent",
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

vi.mock("@renderer/domains/git", () => ({ useCurrentBranch: () => mocks.currentBranch }));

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
    mocks.currentBranch = "";
  });

  it("names the workspace and the branch it has checked out", () => {
    mocks.workspaces = [
      { id: "workspace-1", status: "active", localPath: "/tmp/project", name: "autofix-test" } as never,
    ];
    mocks.currentBranch = "auto/fix-check";
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    expect(screen.getByText("auto/fix-check")).toBeTruthy();
    expect(screen.getByText(/autofix-test/)).toBeTruthy();
  });

  it("starts a Yishan agent chat with the typed message", () => {
    mocks.workspaces = [{ id: "workspace-1", status: "active", localPath: "/tmp/project" }];
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: "Count the files" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(Object.values(agentSessionStore.getState().sessions)).toMatchObject([
      { workspaceId: "workspace-1", cwd: "/tmp/project", initialPrompt: "Count the files", fresh: true },
    ]);
    expect(Object.values(agentSessionStore.getState().sessions)[0]?.agent).toBeUndefined();
  });

  it("starts a Claude Code chat when Claude Code is picked, on Enter", () => {
    mocks.workspaces = [{ id: "workspace-1", status: "active", localPath: "/tmp/project" }];
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("radio", { name: "Claude Code" }));
    const input = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(input, { target: { value: "Review this" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(Object.values(agentSessionStore.getState().sessions)).toMatchObject([
      { title: "agentChat.claude.title", agent: "claude", initialPrompt: "Review this" },
    ]);
  });

  it("does not send an empty message", () => {
    mocks.workspaces = [{ id: "workspace-1", status: "active", localPath: "/tmp/project" }];
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(Object.values(agentSessionStore.getState().sessions)).toEqual([]);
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

    expect(await screen.findByText("Recent")).toBeTruthy();
    expect(mocks.fetchSessionHistory).toHaveBeenCalledWith({ cwd: "/tmp/project", limit: 5 });
    expect(await screen.findByRole("button", { name: /Review the implementation/ })).toBeTruthy();
  });

  it("shows shortcut labels for the other tabs", () => {
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    const shortcuts = Array.from(document.querySelectorAll("kbd"), (kbd) => kbd.textContent);

    expect(shortcuts).toEqual(expect.arrayContaining(["⌘T", "⌘P", "⇧⌘B"]));
  });

  it("runs launch actions when clicked", () => {
    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Open terminal/ }));
    fireEvent.click(screen.getByRole("button", { name: /Open browser tab/ }));
    fireEvent.click(screen.getByRole("button", { name: /Search files/ }));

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

    fireEvent.click(screen.getByRole("button", { name: /New whiteboard/ }));

    expect(mocks.createNewWhiteboard).toHaveBeenCalledWith("workspace-1");
  });

  it("does not show progress detail for active workspaces with stale progress entries", () => {
    mocks.workspaces = [{ id: "workspace-1", status: "active" }];
    mocks.createStepsByWorkspaceId = {
      "workspace-1": [{ id: "worktree", label: "Fetch & create worktree", status: "running" }],
    };

    renderWithQueryClient(<LaunchView workspaceId="workspace-1" />);

    expect(screen.queryByText("You can follow setup progress here while the daemon finishes provisioning.")).toBeNull();
    expect(screen.getByRole("button", { name: /Open terminal/ })).toBeTruthy();
  });
});
