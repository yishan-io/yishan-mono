import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import type { McpServerInfo } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { McpSettingsView } from "./McpSettingsView";

const mocked = {
  list: vi.fn(),
  save: vi.fn(),
  setEnabled: vi.fn(),
  approve: vi.fn(),
};

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
  }),
}));

vi.mock("@renderer/domains/workspace", () => ({
  useSelectedWorkspace: () => ({ workspace: { localPath: "/repo" } }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.mcpListServers": (params) => mocked.list(params),
    "agentSession.mcpSaveServer": (params) => mocked.save(params),
    "agentSession.mcpSetServerEnabled": (params) => mocked.setEnabled(params),
    "agentSession.mcpApproveServer": (params) => mocked.approve(params),
    "computerUse.status": async () => ({ supported: true, enabled: false, version: "1.1.6", installed: false }),
  })),
);

const M = "settings.customize.mcp";

function ShownLocation() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderView() {
  return renderWithQueryClient(
    <MemoryRouter initialEntries={["/settings?tab=mcp"]}>
      <Routes>
        <Route
          path="/settings"
          element={
            <>
              <McpSettingsView />
              <ShownLocation />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

const OCU: McpServerInfo = {
  name: "open-computer-use",
  scope: "user",
  file: "/home/.yishan/agent/mcp.json",
  config: { command: "open-computer-use", args: ["mcp"] },
  transport: "stdio",
  enabled: true,
  approved: true,
  usesOAuth: false,
  signedIn: false,
  toolPrefix: "mcp__open_computer_use__",
};

const DOCS: McpServerInfo = {
  name: "docs",
  scope: "project",
  file: "/repo/.mcp.json",
  config: { url: "https://docs.example.com/mcp" },
  transport: "http",
  enabled: true,
  approved: false,
  usesOAuth: true,
  signedIn: false,
  toolPrefix: "mcp__docs__",
};

const BUILTIN: McpServerInfo = {
  ...OCU,
  name: "computer",
  scope: "builtin",
  file: "",
  toolPrefix: "mcp__computer__",
};

/** Opens a row's "⋯" menu and returns the labels of its items. */
async function openRowMenu(row: HTMLElement): Promise<string[]> {
  fireEvent.click(within(row).getByRole("button", { name: "common.actions.more" }));
  return (await screen.findAllByRole("menuitem")).map((item) => item.textContent ?? "");
}

/** Matches the row's "what it is" line when it lists this item among others ("a · b"). */
const metaItem = (item: string) => (content: string) => content.split(" · ").includes(item);

describe("McpSettingsView", () => {
  beforeEach(() => {
    mocked.list.mockResolvedValue({ servers: [OCU, DOCS], errors: [] });
    mocked.save.mockResolvedValue({});
    mocked.setEnabled.mockResolvedValue({});
    mocked.approve.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists the user's and the selected project's servers with what can be done to each", async () => {
    renderView();

    const ocu = await screen.findByTestId("mcp-server-row-open-computer-use");
    expect(mocked.list).toHaveBeenCalledWith({ cwd: "/repo" });
    expect(within(ocu).getByText("open-computer-use mcp")).toBeTruthy();
    expect(within(ocu).getByText(`${M}.actions.tools`)).toBeTruthy();
    expect(within(ocu).queryByText(`${M}.actions.approve`)).toBeNull();
    expect(await openRowMenu(ocu)).toEqual([`${M}.actions.edit`, `${M}.actions.disable`, `${M}.actions.remove`]);

    const docs = screen.getByTestId("mcp-server-row-docs");
    expect(within(docs).getByText(`${M}.needsApproval`)).toBeTruthy();
    expect(within(docs).getByText(metaItem(`${M}.scope.project`))).toBeTruthy();
    // Nothing connects, nor signs in, before approval.
    expect(within(docs).queryByText(`${M}.actions.tools`)).toBeNull();
    expect(within(docs).queryByText(`${M}.actions.signIn`)).toBeNull();
    expect(within(docs).queryByRole("button", { name: "common.actions.more" })).toBeNull();
  });

  it("shows only a server's most urgent state", async () => {
    mocked.list.mockResolvedValue({
      servers: [
        { ...DOCS, name: "broken", error: "bad config" },
        { ...DOCS, name: "off", enabled: false },
        { ...DOCS, name: "ready", approved: true, signedIn: true },
      ],
      errors: [],
    });
    renderView();

    const broken = await screen.findByTestId("mcp-server-row-broken");
    expect(within(broken).getByText(`${M}.invalid`)).toBeTruthy();
    expect(within(broken).queryByText(`${M}.needsApproval`)).toBeNull();
    const off = screen.getByTestId("mcp-server-row-off");
    expect(within(off).getByText(`${M}.disabled`)).toBeTruthy();
    expect(within(off).queryByText(`${M}.needsApproval`)).toBeNull();
    // Nothing needs a look: no state, and the sign-in is part of what the server is.
    const ready = screen.getByTestId("mcp-server-row-ready");
    expect(within(ready).getByText(metaItem(`${M}.signedIn`))).toBeTruthy();
    expect(within(ready).queryByText(`${M}.signedOut`)).toBeNull();
  });

  it("shows a built-in server's tools but nothing to approve, edit or remove", async () => {
    mocked.list.mockResolvedValue({ servers: [BUILTIN], errors: [] });
    renderView();

    const row = await screen.findByTestId("mcp-server-row-computer");
    expect(within(row).getByText(metaItem(`${M}.scope.builtin`))).toBeTruthy();
    expect(within(row).getByText(`${M}.actions.tools`)).toBeTruthy();
    expect(within(row).queryByText(`${M}.actions.approve`)).toBeNull();
    // Its menu only leads to the Computer use page.
    expect(await openRowMenu(row)).toEqual([`${M}.actions.manageBuiltin`]);
  });

  it("sends a built-in server to the Computer use page to manage it", async () => {
    mocked.list.mockResolvedValue({ servers: [BUILTIN], errors: [] });
    renderView();

    await openRowMenu(await screen.findByTestId("mcp-server-row-computer"));
    fireEvent.click(screen.getByRole("menuitem", { name: `${M}.actions.manageBuiltin` }));

    expect(screen.getByTestId("location").textContent).toBe("/settings?tab=computerUse");
  });

  it("approves a project server after showing what it reaches", async () => {
    renderView();
    fireEvent.click(within(await screen.findByTestId("mcp-server-row-docs")).getByText(`${M}.actions.approve`));

    expect(within(screen.getByRole("dialog")).getByText(/https:\/\/docs\.example\.com\/mcp/)).toBeTruthy();
    fireEvent.click(screen.getByText(`${M}.dialogs.approve.confirm`));

    await waitFor(() => expect(mocked.approve).toHaveBeenCalledWith({ server: "docs", cwd: "/repo" }));
  });

  it("turns a user server off", async () => {
    renderView();
    await openRowMenu(await screen.findByTestId("mcp-server-row-open-computer-use"));
    fireEvent.click(screen.getByRole("menuitem", { name: `${M}.actions.disable` }));

    await waitFor(() =>
      expect(mocked.setEnabled).toHaveBeenCalledWith({ server: "open-computer-use", enabled: false }),
    );
  });

  it("adds a server from its JSON entry and refuses one that is not an object", async () => {
    renderView();
    fireEvent.click(await screen.findByTestId("add-mcp-server-button"));
    fireEvent.change(screen.getByLabelText(`${M}.dialogs.nameLabel`), { target: { value: "notes" } });
    const config = screen.getByLabelText(`${M}.dialogs.configLabel`);

    fireEvent.change(config, { target: { value: "[1]" } });
    fireEvent.click(screen.getByText(`${M}.actions.save`));
    expect(await screen.findByText(`${M}.errors.configNotObject`)).toBeTruthy();

    fireEvent.change(config, { target: { value: '{"url": "https://notes.example.com/mcp"}' } });
    fireEvent.click(screen.getByText(`${M}.actions.save`));
    await waitFor(() =>
      expect(mocked.save).toHaveBeenCalledWith({
        server: "notes",
        config: { url: "https://notes.example.com/mcp" },
      }),
    );
  });
});
