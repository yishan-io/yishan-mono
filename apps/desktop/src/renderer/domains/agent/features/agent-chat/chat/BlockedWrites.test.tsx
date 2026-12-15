import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { SandboxWrite } from "@yishan-io/core/daemon/generated";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groupByFolder } from "./BlockedWrites";
import { ChatBlockedEntries } from "./ChatBlockedEntries";

const mocked = vi.hoisted(() => ({
  stored: { value: undefined as unknown },
  writes: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values?: { folder?: string; programs?: string }) =>
      values?.folder ? `${key} ${values.folder} (${values.programs})` : key,
  }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "preferences.get": async () => ({ found: true, value: mocked.stored.value }),
    "preferences.set": async ({ value }) => {
      mocked.stored.value = value;
      return { found: true, value };
    },
    "sandbox.listWrites": async (params) => ({ writes: mocked.writes(params) }),
    "sandbox.dismissWrite": async (params) => mocked.dismiss(params),
    "sandbox.listDomains": async () => ({ domains: [] }),
  })),
);

const K = "agentChat.blocked";

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{`${pathname}${search}`}</output>;
}

function renderEntries() {
  return renderWithQueryClient(
    <MemoryRouter>
      <ChatBlockedEntries sessionId="s" />
      <Location />
    </MemoryRouter>,
  );
}

const BLOCKED: SandboxWrite = {
  ownerKind: "chat",
  sessionId: "s",
  workspaceId: "w",
  projectId: "p",
  title: "",
  program: "claude",
  folder: "/Users/me/code/other",
  path: "/Users/me/code/other/a.txt",
  blocked: true,
  dismissed: false,
  count: 1,
  lastAt: new Date().toISOString(),
  canAllow: true,
};

describe("BlockedWrites", () => {
  beforeEach(() => {
    mocked.stored.value = { write: { mode: "enforce", folders: ["/Users/me/allowed"] } };
  });

  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.clearAllMocks();
  });

  it("groups the writes of one folder into one entry, with every program", () => {
    const grouped = groupByFolder([
      BLOCKED,
      { ...BLOCKED, program: "sh" },
      { ...BLOCKED, program: "sh", path: "/Users/me/code/other/b.txt" },
      { ...BLOCKED, folder: "/Users/me/elsewhere" },
    ]);
    expect(grouped.map(({ folder, programs }) => [folder, programs])).toEqual([
      ["/Users/me/code/other", ["claude", "sh"]],
      ["/Users/me/elsewhere", ["claude"]],
    ]);
  });

  it("shows each blocked folder once, without recorded, dismissed or since allowed ones", async () => {
    mocked.writes.mockReturnValue([
      BLOCKED,
      { ...BLOCKED, program: "sh" },
      { ...BLOCKED, folder: "/Users/me/recorded", blocked: false },
      { ...BLOCKED, folder: "/Users/me/dismissed", dismissed: true },
      { ...BLOCKED, folder: "/Users/me/allowed/deeper" },
    ]);
    renderEntries();

    expect(await screen.findByText(`${K}.write /Users/me/code/other (claude, sh)`)).toBeTruthy();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(mocked.writes).toHaveBeenCalledWith({ sessionId: "s" });
  });

  it("shows nothing once the project no longer blocks writes", async () => {
    mocked.stored.value = { write: { mode: "enforce" }, projects: { p: { write: { mode: "record" } } } };
    mocked.writes.mockReturnValue([BLOCKED]);
    renderEntries();

    await waitFor(() => expect(mocked.writes).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("allows the folder for the chat's project, after which the entry goes", async () => {
    mocked.writes.mockReturnValue([BLOCKED]);
    renderEntries();
    fireEvent.click(await screen.findByRole("button", { name: `${K}.allowInProject` }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(mocked.stored.value).toMatchObject({
      write: { folders: ["/Users/me/allowed"] },
      projects: { p: { write: { folders: ["/Users/me/code/other"] } } },
    });
  });

  it("offers no allow button for a folder too broad to allow", async () => {
    mocked.writes.mockReturnValue([{ ...BLOCKED, folder: "/Users/me", canAllow: false }]);
    renderEntries();

    expect(await screen.findByText(`${K}.write /Users/me (claude) ${K}.tooBroad`)).toBeTruthy();
    expect(screen.queryByRole("button", { name: `${K}.allowInProject` })).toBeNull();
  });

  it("dismisses a folder without allowing it", async () => {
    mocked.writes.mockReturnValueOnce([BLOCKED]).mockReturnValue([{ ...BLOCKED, dismissed: true }]);
    renderEntries();
    fireEvent.click(await screen.findByRole("button", { name: `${K}.dismiss` }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(mocked.dismiss).toHaveBeenCalledWith({ sessionId: "s", folder: "/Users/me/code/other" });
    expect(mocked.stored.value).toEqual({ write: { mode: "enforce", folders: ["/Users/me/allowed"] } });
  });

  it("opens the agent limits of the chat's project", async () => {
    mocked.writes.mockReturnValue([BLOCKED]);
    renderEntries();
    fireEvent.click(await screen.findByRole("button", { name: `${K}.openLimits` }));

    expect(screen.getByTestId("location").textContent).toBe("/settings?tab=agentLimits&project=p");
  });
});
