import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { SandboxDomain, SandboxWrite } from "@yishan-io/core/daemon/generated";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentLimitsSettingsView } from "./AgentLimitsSettingsView";

const mocked = vi.hoisted(() => ({
  stored: { value: undefined as unknown },
  writes: vi.fn(),
  domains: vi.fn(),
  clearWrites: vi.fn(),
  clearDomains: vi.fn(),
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
    "preferences.set": async ({ value }) => {
      mocked.stored.value = value;
      return { found: true, value };
    },
    "sandbox.status": async () => ({ supported: mocked.supported.value }),
    "sandbox.listWrites": async (params) => ({ writes: mocked.writes(params) }),
    "sandbox.clearWrites": async (params) => mocked.clearWrites(params),
    "sandbox.listDomains": async (params) => ({ domains: mocked.domains(params) }),
    "sandbox.clearDomains": async (params) => mocked.clearDomains(params),
  })),
);

const K = "settings.agentLimits";
const W = "settings.sandbox";
const N = "settings.networkLimits";
const MODES = "settings.sandbox.mode.options";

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

function Location() {
  const { search } = useLocation();
  return <output data-testid="location">{search}</output>;
}

function renderPage(search = "?tab=agentLimits") {
  return renderWithQueryClient(
    <MemoryRouter initialEntries={[`/settings${search}`]}>
      <AgentLimitsSettingsView />
      <Location />
    </MemoryRouter>,
  );
}

const defaults = () => within(screen.getByTestId("agent-limits-default"));

/** Opens the project default's dialog from its card. */
async function openDefault() {
  fireEvent.click(within(await screen.findByTestId("agent-limits-default-card")).getByRole("button"));
  await screen.findByTestId("agent-limits-default");
}

const project = () => within(screen.getByTestId("agent-limits-project"));
const dialog = () => within(screen.getByRole("dialog"));

async function pickMode(scope: ReturnType<typeof within>, label: string, option: string) {
  fireEvent.mouseDown(scope.getByRole("combobox", { name: label }));
  fireEvent.click(within(await screen.findByRole("listbox")).getByText(option));
}

/**
 * Sets up the only project in the dialog, picked with the keyboard: the menu draws just the rows in view, which jsdom
 * has none of.
 */
async function setUpProject() {
  fireEvent.click(await screen.findByRole("button", { name: `${K}.projects.setUp` }));
  await screen.findByRole("dialog");
  expect(screen.queryByTestId("agent-limits-project")).toBeNull();
  const field = dialog().getByRole("combobox", { name: `${K}.projects.field` });
  fireEvent.change(field, { target: { value: "Project" } });
  fireEvent.keyDown(field, { key: "ArrowDown" });
  fireEvent.keyDown(field, { key: "Enter" });
}

describe("AgentLimitsSettingsView", () => {
  beforeEach(() => {
    mocked.stored.value = undefined;
    mocked.supported.value = true;
    mocked.writes.mockReturnValue([]);
    mocked.domains.mockReturnValue([]);
  });

  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.clearAllMocks();
  });

  it("edits the default's write and network modes separately in its dialog, each with its notes", async () => {
    renderPage();
    expect(await screen.findByText(`${K}.summary.write · ${K}.summary.network`)).toBeTruthy();
    await openDefault();
    expect(defaults().getByRole("combobox", { name: `${W}.mode.label` }).textContent).toBe(`${MODES}.off`);
    expect(screen.queryByText(`${W}.nestedWarning`)).toBeNull();

    await pickMode(defaults(), `${W}.mode.label`, `${MODES}.enforce`);
    await waitFor(() => expect(mocked.stored.value).toMatchObject({ write: { mode: "enforce" } }));
    expect(screen.getByText(`${W}.nestedWarning`)).toBeTruthy();

    await pickMode(defaults(), `${N}.mode.label`, `${MODES}.record`);
    await waitFor(() =>
      expect(mocked.stored.value).toEqual({
        write: { mode: "enforce", folders: [] },
        network: { mode: "record", domains: [] },
        projects: {},
      }),
    );
    expect(screen.getByText(`${N}.notes.record`)).toBeTruthy();

    fireEvent.click(dialog().getByRole("button", { name: `${K}.project.done` }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("lists only the projects that differ, with what each changes", async () => {
    mocked.stored.value = {
      projects: { p: { write: { mode: "enforce" }, network: { domains: ["a.com"] } }, q: { write: {} } },
    };
    renderPage();

    expect(await screen.findByText("Project P")).toBeTruthy();
    expect(screen.getByText(`${K}.summary.write · ${K}.summary.domains`)).toBeTruthy();
    expect(screen.queryByText(`${K}.projects.unknown`)).toBeNull(); // q sets nothing of its own
    expect(screen.queryByTestId("agent-limits-project")).toBeNull();

    const [, editProject] = within(screen.getByTestId("agent-limits-projects")).getAllByRole("button", {
      name: `${K}.projects.edit`,
    }); // the first edits the default
    if (!editProject) throw new Error("no Edit button for the project");
    fireEvent.click(editProject);
    expect(await dialog().findByTestId("agent-limits-project")).toBeTruthy();
    expect(dialog().queryByRole("combobox", { name: `${K}.projects.field` })).toBeNull();
    expect(screen.getByTestId("location").textContent).toBe("?tab=agentLimits&project=p");
  });

  it("lists only the project default while no project differs, and sets one up in the dialog", async () => {
    renderPage();
    const rows = within(await screen.findByTestId("agent-limits-projects"));
    expect(rows.getAllByRole("button", { name: `${K}.projects.edit` })).toHaveLength(1);
    await setUpProject();
    expect(await dialog().findByTestId("agent-limits-project")).toBeTruthy();

    await pickMode(project(), `${N}.mode.label`, `${MODES}.enforce`);
    await waitFor(() =>
      expect(mocked.stored.value).toMatchObject({ projects: { p: { network: { mode: "enforce" } } } }),
    );
    // Set up, the project no longer offers itself to be picked.
    expect(dialog().queryByRole("combobox", { name: `${K}.projects.field` })).toBeNull();

    fireEvent.click(dialog().getByRole("button", { name: `${K}.project.done` }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(`${K}.summary.network`)).toBeTruthy();
  });

  it("shows what a project follows, overrides one mode, and goes back to the default", async () => {
    mocked.stored.value = { write: { mode: "record", folders: ["/shared"] } };
    renderPage("?tab=agentLimits&project=p");
    await screen.findByTestId("agent-limits-project");
    expect(project().getByRole("combobox", { name: `${W}.mode.label` }).textContent).toBe(`${K}.inheritOption`);
    expect(project().getAllByText(`${K}.followsDefault`)).toHaveLength(2);
    expect(project().getByText("/shared")).toBeTruthy();
    expect(project().getAllByText(`${K}.fromDefault`)).toHaveLength(1);

    await pickMode(project(), `${W}.mode.label`, `${MODES}.off`);
    await waitFor(() =>
      expect(mocked.stored.value).toMatchObject({
        write: { mode: "record", folders: ["/shared"] },
        projects: { p: { write: { mode: "off", folders: [] } } },
      }),
    );
    expect(project().getAllByText(`${K}.followsDefault`)).toHaveLength(1); // the network still follows

    fireEvent.click(project().getByRole("button", { name: `${K}.useDefault` }));
    await waitFor(() => expect(project().getAllByText(`${K}.followsDefault`)).toHaveLength(2));

    await pickMode(project(), `${N}.mode.label`, `${MODES}.enforce`);
    expect(await screen.findByText(`${N}.notes.enforce`)).toBeTruthy();
    fireEvent.click(dialog().getByRole("button", { name: `${K}.project.reset` }));
    await waitFor(() => expect((mocked.stored.value as { projects: object }).projects).toEqual({}));
    expect(screen.queryByText(`${N}.notes.enforce`)).toBeNull();
  });

  it("marks the default's folders apart from the project's own, and closes the dialog", async () => {
    mocked.stored.value = { write: { folders: ["/shared"] }, projects: { p: { write: { folders: ["/own"] } } } };
    renderPage("?tab=agentLimits&project=p");
    await screen.findByTestId("agent-limits-project");
    expect(project().getByText("/own")).toBeTruthy();
    expect(project().queryByText(`${K}.fromDefault`)).toBeTruthy(); // the default's folder, not removable

    fireEvent.click(project().getByRole("button", { name: `${W}.folders.remove` }));
    await waitFor(() => expect(mocked.stored.value).toMatchObject({ projects: { p: { write: { folders: [] } } } }));

    fireEvent.click(dialog().getByRole("button", { name: `${K}.project.done` }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("location").textContent).toBe("?tab=agentLimits");
  });

  it("adds a default domain from a pasted link, and removes it", async () => {
    renderPage();
    await openDefault();
    fireEvent.click(defaults().getByRole("button", { name: `${N}.domains.add` }));
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: `${N}.domains.submit` });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(`${N}.domains.field`), { target: { value: "https://Example.com/docs" } });
    fireEvent.click(submit);

    expect(await defaults().findByText("example.com")).toBeTruthy();
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1)); // the default's stays open
    expect(mocked.stored.value).toMatchObject({ network: { domains: ["example.com"] } });

    fireEvent.click(defaults().getByRole("button", { name: `${N}.domains.remove` }));
    await waitFor(() => expect(mocked.stored.value).toMatchObject({ network: { domains: [] } }));
  });

  it("allows a written folder and a reached domain for their project, and clears the lists", async () => {
    mocked.stored.value = { write: { mode: "enforce", folders: [] } };
    mocked.writes.mockReturnValue([WRITE, { ...WRITE, folder: "/Users/me", path: "/Users/me/.z", canAllow: false }]);
    mocked.domains.mockReturnValue([REACHED]);
    renderPage();
    expect(await screen.findByText("/Users/me/.z")).toBeTruthy();
    // Each entry says which project, and which chat in it, wrote or connected.
    expect(screen.getAllByText(/^Project P · settings\.sandbox\.writes\.chat · zsh/)).toHaveLength(2);
    expect(screen.getByText(/^Project P · settings\.sandbox\.writes\.chat · settings\.networkLimits/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: `${W}.writes.allow` })); // only the first write offers it
    await waitFor(() =>
      expect(mocked.stored.value).toMatchObject({ projects: { p: { write: { folders: ["/Users/me/other"] } } } }),
    );
    fireEvent.click(screen.getByRole("button", { name: `${N}.reached.allow` }));
    await waitFor(() =>
      expect(mocked.stored.value).toMatchObject({ projects: { p: { network: { domains: ["example.com"] } } } }),
    );
    expect(screen.getAllByRole<HTMLButtonElement>("button", { name: `${W}.writes.allowed` })).toHaveLength(2);

    for (const clear of screen.getAllByRole("button", { name: `${W}.writes.clear` })) fireEvent.click(clear);
    await waitFor(() => expect(mocked.clearWrites).toHaveBeenCalledWith({}));
    await waitFor(() => expect(mocked.clearDomains).toHaveBeenCalledWith({}));
  });

  it("cannot be turned on where the limits do not run", async () => {
    mocked.supported.value = false;
    renderPage();
    expect(await screen.findByText(`${K}.unsupported`)).toBeTruthy();
    await openDefault();
    for (const mode of defaults().getAllByRole("combobox")) expect(mode.getAttribute("aria-disabled")).toBe("true");
  });
});
