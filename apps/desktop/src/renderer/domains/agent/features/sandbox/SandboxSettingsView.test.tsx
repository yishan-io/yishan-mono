import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { SandboxWrite } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SandboxSettingsView } from "./SandboxSettingsView";

const mocked = vi.hoisted(() => ({
  stored: { value: undefined as unknown },
  set: vi.fn(),
  writes: vi.fn(),
  clear: vi.fn(),
  supported: { value: true },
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
    "preferences.get": async () =>
      mocked.stored.value === undefined ? { found: false } : { found: true, value: mocked.stored.value },
    "preferences.set": async (params) => {
      mocked.set(params.value);
      return { found: true, value: params.value };
    },
    "sandbox.status": async () => ({ supported: mocked.supported.value }),
    "sandbox.listWrites": async (params) => ({ writes: mocked.writes(params) }),
    "sandbox.clearWrites": async (params) => mocked.clear(params),
  })),
);

const K = "settings.sandbox";

/** The network settings, which this page leaves as they are. */
const NETWORK = { mode: "off", domains: [] };

const WRITE: SandboxWrite = {
  ownerKind: "chat",
  sessionId: "s",
  workspaceId: "w",
  projectId: "p",
  title: "",
  program: "zsh",
  folder: "/Users/me/other",
  path: "/Users/me/other/file",
  blocked: true,
  dismissed: false,
  count: 2,
  lastAt: new Date().toISOString(),
  canAllow: true,
};

async function pickMode(option: string) {
  fireEvent.mouseDown(await screen.findByRole("combobox", { name: `${K}.mode.label` }));
  fireEvent.click(within(await screen.findByRole("listbox")).getByText(option));
}

/** Picks the only project with the keyboard: the menu draws just the rows in view, which jsdom has none of. */
async function pickProject() {
  const field = await screen.findByRole("combobox", { name: `${K}.project` });
  fireEvent.change(field, { target: { value: "Project" } });
  fireEvent.keyDown(field, { key: "ArrowDown" });
  fireEvent.keyDown(field, { key: "Enter" });
}

describe("SandboxSettingsView", () => {
  beforeEach(() => {
    mocked.stored.value = undefined;
    mocked.supported.value = true;
    mocked.writes.mockReturnValue([]);
  });

  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.clearAllMocks();
  });

  it("is off until a mode is chosen, and warns about programs that do not run in it", async () => {
    renderWithQueryClient(<SandboxSettingsView />);
    expect((await screen.findByRole("combobox", { name: `${K}.mode.label` })).textContent).toBe(
      `${K}.mode.options.off`,
    );
    expect(screen.queryByText(`${K}.nestedWarning`)).toBeNull();

    await pickMode(`${K}.mode.options.enforce`);

    await waitFor(() =>
      expect(mocked.set).toHaveBeenCalledWith({
        write: { mode: "enforce", folders: [] },
        network: NETWORK,
        projects: {},
      }),
    );
    expect(screen.getByText(`${K}.nestedWarning`)).toBeTruthy();
  });

  it("changes one project without touching the settings of all projects", async () => {
    mocked.stored.value = { write: { mode: "record", folders: ["/shared"] } };
    renderWithQueryClient(<SandboxSettingsView />);
    await pickProject();
    expect(screen.getByRole("combobox", { name: `${K}.mode.label` }).textContent).toBe(`${K}.mode.inherit`);
    expect(screen.getByText(`${K}.folders.inherited`)).toBeTruthy();
    expect(mocked.writes).toHaveBeenLastCalledWith({ projectId: "p" });

    await pickMode(`${K}.mode.options.off`);

    await waitFor(() =>
      expect(mocked.set).toHaveBeenCalledWith({
        write: { mode: "record", folders: ["/shared"] },
        network: NETWORK,
        projects: { p: { write: { mode: "off", folders: [] }, network: { domains: [] } } },
      }),
    );
  });

  it("allows a written folder for the project it belongs to", async () => {
    mocked.stored.value = { write: { mode: "enforce", folders: [] } };
    mocked.writes.mockReturnValue([WRITE, { ...WRITE, folder: "/Users/me", path: "/Users/me/.z", canAllow: false }]);
    renderWithQueryClient(<SandboxSettingsView />);
    expect(await screen.findByText("/Users/me/.z")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: `${K}.writes.allow` })); // only the first write offers it

    await waitFor(() =>
      expect(mocked.set).toHaveBeenCalledWith({
        write: { mode: "enforce", folders: [] },
        network: NETWORK,
        projects: { p: { write: { folders: ["/Users/me/other"] }, network: { domains: [] } } },
      }),
    );
    const allowed = await screen.findByRole<HTMLButtonElement>("button", { name: `${K}.writes.allowed` });
    expect(allowed.disabled).toBe(true);
  });

  it("clears the list", async () => {
    mocked.writes.mockReturnValue([WRITE]);
    renderWithQueryClient(<SandboxSettingsView />);
    fireEvent.click(await screen.findByRole("button", { name: `${K}.writes.clear` }));
    await waitFor(() => expect(mocked.clear).toHaveBeenCalledWith({}));
  });

  it("cannot be turned on where the sandbox does not run", async () => {
    mocked.supported.value = false;
    renderWithQueryClient(<SandboxSettingsView />);
    expect(await screen.findByText(`${K}.unsupported`)).toBeTruthy();
    expect(screen.getByRole("combobox", { name: `${K}.mode.label` }).getAttribute("aria-disabled")).toBe("true");
  });
});
