import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { SandboxDomain } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NetworkLimitsSettingsView } from "./NetworkLimitsSettingsView";

const mocked = vi.hoisted(() => ({
  stored: { value: undefined as unknown },
  domains: vi.fn(),
  clear: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/domains/workspace", () => ({
  useVisibleProjects: () => [{ id: "p", name: "Project P" }],
  useWorkspaces: () => [{ id: "w", name: "Login fix" }],
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "preferences.get": async () => ({ found: true, value: mocked.stored.value }),
    "preferences.set": async ({ value }) => {
      mocked.stored.value = value;
      return { found: true, value };
    },
    "sandbox.status": async () => ({ supported: true }),
    "sandbox.listDomains": async (params) => ({ domains: mocked.domains(params) }),
    "sandbox.clearDomains": async (params) => mocked.clear(params),
  })),
);

const K = "settings.networkLimits";
const WRITES = { mode: "enforce", folders: ["/shared"] };

const REACHED: SandboxDomain = {
  ownerKind: "chat",
  sessionId: "s",
  workspaceId: "w",
  projectId: "p",
  title: "",
  domain: "example.com",
  blocked: false,
  dismissed: false,
  count: 2,
  lastAt: new Date().toISOString(),
};

describe("NetworkLimitsSettingsView", () => {
  beforeEach(() => {
    mocked.stored.value = { write: WRITES };
    mocked.domains.mockReturnValue([]);
  });

  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.clearAllMocks();
  });

  it("has a mode of its own, next to the one for writes", async () => {
    renderWithQueryClient(<NetworkLimitsSettingsView />);
    const mode = await screen.findByRole("combobox", { name: `${K}.mode.label` });
    expect(mode.textContent).toBe("settings.sandbox.mode.options.off");

    fireEvent.mouseDown(mode);
    fireEvent.click(within(await screen.findByRole("listbox")).getByText("settings.sandbox.mode.options.record"));

    expect(await screen.findByText(`${K}.notes.record`)).toBeTruthy();
    expect(mocked.stored.value).toMatchObject({ write: WRITES, network: { mode: "record", domains: [] } });
  });

  it("adds a domain from a pasted link, and removes it", async () => {
    renderWithQueryClient(<NetworkLimitsSettingsView />);
    fireEvent.click(await screen.findByRole("button", { name: `${K}.domains.add` }));
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: `${K}.domains.submit` });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(`${K}.domains.field`), { target: { value: "https://Example.com/docs" } });
    fireEvent.click(submit);

    expect(await screen.findByText("example.com")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocked.stored.value).toMatchObject({ write: WRITES, network: { domains: ["example.com"] } });

    fireEvent.click(screen.getByRole("button", { name: `${K}.domains.remove` }));
    await waitFor(() => expect(mocked.stored.value).toMatchObject({ network: { domains: [] } }));
  });

  it("allows a reached domain for the project it belongs to, and clears the list", async () => {
    mocked.domains.mockReturnValue([REACHED]);
    renderWithQueryClient(<NetworkLimitsSettingsView />);
    fireEvent.click(await screen.findByRole("button", { name: `${K}.reached.allow` }));
    const allowed = await screen.findByRole<HTMLButtonElement>("button", { name: "settings.sandbox.writes.allowed" });
    expect(allowed.disabled).toBe(true);
    expect(mocked.stored.value).toMatchObject({ projects: { p: { network: { domains: ["example.com"] } } } });

    fireEvent.click(screen.getByRole("button", { name: "settings.sandbox.writes.clear" }));
    await waitFor(() => expect(mocked.clear).toHaveBeenCalledWith({}));
  });
});
