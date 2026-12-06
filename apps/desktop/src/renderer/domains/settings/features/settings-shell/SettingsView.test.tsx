// @vitest-environment jsdom

import { voiceQueries } from "@renderer/domains/agent";
import { themePreference } from "@renderer/domains/preferences";
import { cachedPreference, seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

// Lazy settings tabs load real feature modules under full-suite load; the
// default 5s per-test timeout is too tight for the first load.
vi.setConfig({ testTimeout: 30000 });
import { sessionStore } from "../../../../domains/session/state/sessionStore";
import { SettingsView } from "./SettingsView";

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/platform/platform", () => ({
  getRendererPlatform: () => "linux",
}));

vi.mock("@renderer/domains/notification/features/settings/NotificationSettingsView", () => ({
  NotificationSettingsView: ({ focusItemId }: { focusItemId?: string | null }) => (
    <div data-testid="notification-settings-panel" data-focus-item-id={focusItemId ?? ""} />
  ),
}));

vi.mock("../cli/CLISettingsView", () => ({
  CLISettingsView: () => <div data-testid="cli-settings-panel" />,
}));

vi.mock("../cli/AgentCliSettingsView", () => ({
  AgentCliSettingsView: () => <div data-testid="agent-settings-panel" />,
}));

vi.mock("@renderer/domains/agent/features/customize/AgentsSettingsView", () => ({
  AgentsSettingsView: () => <div data-testid="agents-settings-panel" />,
}));

vi.mock("@renderer/domains/agent/features/customize/ComputerUseSettingsView", () => ({
  ComputerUseSettingsView: () => <div data-testid="computer-use-settings-panel" />,
}));

vi.mock("@renderer/domains/terminal/features/manage-terminal-sessions/TerminalSettingsView", () => ({
  TerminalSettingsView: () => <div data-testid="terminal-settings-panel" />,
}));

vi.mock("../daemon/DaemonSettingsView", () => ({
  DaemonSettingsView: () => <div data-testid="daemon-settings-panel" />,
}));

vi.mock("../workspace/GitWorkspaceSettingsView", () => ({
  GitWorkspaceSettingsView: () => <div data-testid="git-workspace-settings-panel" />,
}));

vi.mock("../keybindings/KeybindingsSettingsView", () => ({
  KeybindingsSettingsView: () => <div data-testid="keybindings-settings-panel" />,
}));

vi.mock("@renderer/domains/agent/features/customize/SkillsSettingsView", () => ({
  SkillsSettingsView: () => <div data-testid="skills-settings-panel" />,
}));

vi.mock("@renderer/domains/local-task", () => ({
  TaskTagsSettingsView: () => <div data-testid="local-task-tags-settings-panel" />,
}));

describe("SettingsView", () => {
  afterEach(() => {
    rendererQueryClient.clear();
    sessionStore.setState({ status: "signed-out", currentUser: null, organizations: [] });
    cleanup();
    vi.clearAllMocks();
  });

  it("renders notification panel when notifications tab is selected", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=notifications"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("notification-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("navigates back to workspace view from settings back button", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=notifications"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
          <Route path="/" element={<div data-testid="repos-view" />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("settings-back-button"));

    expect(screen.getByTestId("repos-view")).toBeTruthy();
  });

  it("searches and selects one notification setting item", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=notifications"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText("settings.searchPlaceholder"), {
      target: { value: "volume" },
    });

    fireEvent.click(await screen.findByRole("button", { name: /org\.settings\.notifications\.volume/ }));

    expect(
      (await screen.findByTestId("notification-settings-panel", {}, { timeout: 30000 })).getAttribute(
        "data-focus-item-id",
      ),
    ).toBe("volume");
  });

  it("opens appearance when the link names no tab", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("settings-theme-option-light", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("renders appearance theme cards and triggers preference change", async () => {
    seedPreference(themePreference);
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=appearance"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("settings-theme-option-light", {}, { timeout: 30000 })).toBeTruthy();
    expect(screen.getByTestId("settings-theme-option-dark")).toBeTruthy();
    expect(screen.getByTestId("settings-theme-option-system").getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByTestId("settings-theme-option-dark"));

    expect(cachedPreference(themePreference)?.theme).toBe("dark");
  });

  it("matches appearance theme settings in search and opens appearance tab", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=notifications"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText("settings.searchPlaceholder"), {
      target: { value: "dark" },
    });

    fireEvent.click(await screen.findByRole("button", { name: /settings\.appearance\.theme\.title/ }));

    expect(await screen.findByTestId("settings-theme-option-dark", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("places Task Tags in the Work sidebar section", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=localTags"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    const tagManagement = await screen.findByRole("button", { name: "settings.items.localTags" });
    expect(tagManagement.parentElement?.parentElement?.parentElement?.textContent).toContain("settings.sections.work");
    expect(tagManagement.querySelector("svg")).toBeTruthy();
    // The open page's entry is marked selected, with the selected background.
    expect(tagManagement.classList).toContain("Mui-selected");
    expect(getComputedStyle(tagManagement).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  });

  it("renders local task tags panel when localTags tab is selected", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=localTags"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("local-task-tags-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("matches local task tags in search and opens the localTags tab", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=notifications"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText("settings.searchPlaceholder"), {
      target: { value: "colors" },
    });

    expect(await screen.findByText("settings.items.localTags")).toBeTruthy();

    fireEvent.click(await screen.findByRole("button", { name: /settings\.localTasks\.tagManagement\.title/ }));

    expect(await screen.findByTestId("local-task-tags-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("renders terminal panel when terminal tab is selected", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=terminal"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("terminal-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("renders daemon panel when daemon tab is selected", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=daemon"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("daemon-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("matches daemon settings in search and opens daemon tab", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=notifications"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText("settings.searchPlaceholder"), {
      target: { value: "websocket" },
    });

    fireEvent.click(await screen.findByRole("button", { name: /settings\.daemon\.title/ }));

    expect(await screen.findByTestId("daemon-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("lists Computer Use in the Agent sidebar section and finds it by its permissions", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=notifications"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    const computerUse = screen.getByRole("button", { name: "settings.items.computerUse" });
    expect(computerUse.parentElement?.parentElement?.parentElement?.textContent).toContain("settings.sections.agent");

    fireEvent.change(screen.getByPlaceholderText("settings.searchPlaceholder"), {
      target: { value: "screenRecording" },
    });
    fireEvent.click(await screen.findByRole("button", { name: /settings\.customize\.computerUse\.title/ }));

    expect(await screen.findByTestId("computer-use-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it.each([
    ["skills", "skills-settings-panel"],
    ["agents", "agents-settings-panel"],
    ["", "skills-settings-panel"],
  ])("maps a legacy customize link with focus %j to its own page", async (focus, panel) => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={[`/settings?tab=customize&focus=${focus}`]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId(panel, {}, { timeout: 30000 })).toBeTruthy();
  });

  it("opens appearance for an unknown tab", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=nope"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("settings-theme-option-light", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("renders git workspace settings panel when workspace tab is selected", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=workspace"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("git-workspace-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("renders the agent CLIs page when the agentCli tab is selected", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=agentCli"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("agent-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("renders the command line tools page when the cli tab is selected", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=cli"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("cli-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("renders current user profile details on account tab", async () => {
    sessionStore.setState({
      status: "signed-in",
      currentUser: {
        id: "user-1",
        email: "user@example.com",
        name: "Test User",
        avatarUrl: "https://example.com/avatar.png",
      },
      organizations: [
        {
          id: "org-1",
          name: "Acme Org",
          plan: "pro",
          members: [{ userId: "user-1", role: "admin" }],
        },
      ],
    });

    rendererQueryClient.setQueryData(voiceQueries.usage(getQueryScope(), "org-1").queryKey, {
      quotaMinutes: 300,
      usedSeconds: 120,
      remainingSeconds: 17_880,
    });

    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=account"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
      rendererQueryClient,
    );

    expect(await screen.findByText("settings.account.title", {}, { timeout: 30000 })).toBeTruthy();
    expect(screen.getAllByText("Test User").length).toBeGreaterThan(0);
    expect(screen.getAllByText("user@example.com").length).toBeGreaterThan(0);
    expect(screen.getByText("user-1")).toBeTruthy();
    expect(screen.getByText("Acme Org")).toBeTruthy();
    expect(screen.getByText("Pro")).toBeTruthy();
    expect(screen.getByText("admin")).toBeTruthy();
    expect(screen.getByText("settings.account.organization.title")).toBeTruthy();
    expect(screen.getByText("settings.account.usage.title")).toBeTruthy();
    expect(screen.getByText("settings.account.usage.voiceInput")).toBeTruthy();
    expect(screen.getByText("settings.account.usage.summary")).toBeTruthy();
  });

  it("renders the account profile on the account tab", async () => {
    sessionStore.setState({
      status: "signed-in",
      currentUser: {
        id: "user-1",
        email: "user@example.com",
        name: "Test User",
        avatarUrl: null,
      },
      organizations: [],
    });

    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=account"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("settings.account.title", {}, { timeout: 30000 })).toBeTruthy();
    expect(screen.getAllByText("Test User").length).toBeGreaterThan(0);
    expect(screen.getByText("settings.account.organization.empty")).toBeTruthy();
    expect(screen.queryByText("settings.account.usage.title")).toBeNull();
  });

  it("offers the sign-in without a cloud account", async () => {
    sessionStore.setState({ status: "signed-out", currentUser: null, organizations: [] });

    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=account"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("settings.account.signedOut", {}, { timeout: 30000 })).toBeTruthy();
    expect(screen.getByRole("button", { name: "settings.account.signIn" })).toBeTruthy();
  });

  it("matches agent CLI settings in search and opens the agentCli tab", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=notifications"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText("settings.searchPlaceholder"), {
      target: { value: "codex" },
    });

    fireEvent.click(await screen.findByRole("button", { name: /settings\.agents\.items\.codex/ }));

    expect(await screen.findByTestId("agent-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });

  it("renders keybindings panel when keybindings tab is selected", async () => {
    renderWithQueryClient(
      <MemoryRouter initialEntries={["/settings?tab=keybindings"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId("keybindings-settings-panel", {}, { timeout: 30000 })).toBeTruthy();
  });
});
