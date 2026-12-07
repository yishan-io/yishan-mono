import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import type { AgentRoleInfo } from "@shared/contracts/generated/daemon";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentsSettingsView } from "./AgentsSettingsView";

const mocked = {
  listRoles: vi.fn(),
  roleDetail: vi.fn(),
  saveRole: vi.fn(),
  removeRole: vi.fn(),
};

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
  }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.listRoles": () => mocked.listRoles(),
    "agentSession.roleDetail": (params) => mocked.roleDetail(params),
    "agentSession.saveRole": (params) => mocked.saveRole(params),
    "agentSession.removeRole": (params) => mocked.removeRole(params),
  })),
);

const BUILTIN: AgentRoleInfo = {
  name: "explore",
  description: "Read-only explorer",
  access: "read",
  source: "builtin",
};

const USER: AgentRoleInfo = {
  name: "my-helper",
  description: "My custom helper",
  access: "write",
  source: "user",
};

const OVERRIDING: AgentRoleInfo = {
  name: "general",
  description: "My own general role",
  access: "write",
  source: "user",
  overrides: true,
};

const A = "settings.customize.agents";

function listing(roles: AgentRoleInfo[], problems: { path: string; field?: string; reason: string }[] = []) {
  mocked.listRoles.mockResolvedValue({ roles, problems });
}

/** Opens a row's "⋯" menu (the only one, unless a row is given) and returns the labels of its items. */
async function openRowMenu(row?: HTMLElement): Promise<string[]> {
  fireEvent.click((row ? within(row) : screen).getByRole("button", { name: "common.actions.more" }));
  return (await screen.findAllByRole("menuitem")).map((item) => item.textContent ?? "");
}

/** Closes the open row menu. */
async function closeRowMenu() {
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
}

/** Chooses an action from a row's "⋯" menu (the only one, unless a row is given). */
async function chooseRowAction(label: string, row?: HTMLElement) {
  await openRowMenu(row);
  fireEvent.click(screen.getByRole("menuitem", { name: label }));
}

/** Matches the row's "what it is" line when it lists this item among others ("a · b"). */
const metaItem = (item: string) => (content: string) => content.split(" · ").includes(item);

describe("AgentsSettingsView", () => {
  beforeEach(() => {
    mocked.saveRole.mockResolvedValue({ saved: true });
    mocked.removeRole.mockResolvedValue({ removed: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders built-in and user roles with their origin and access", async () => {
    listing([BUILTIN, USER]);

    renderWithQueryClient(<AgentsSettingsView />);

    const builtinRow = await screen.findByTestId("agent-row-explore");
    expect(within(builtinRow).getByLabelText("common.origin.official")).toBeTruthy();
    expect(within(builtinRow).getByText(metaItem(`${A}.access.read`))).toBeTruthy();
    expect(within(builtinRow).getByText("Read-only explorer")).toBeTruthy();

    const userRow = screen.getByTestId("agent-row-my-helper");
    expect(within(userRow).getByLabelText("common.origin.user")).toBeTruthy();
    expect(within(userRow).getByText(metaItem(`${A}.access.write`))).toBeTruthy();
    expect(within(userRow).queryByText(metaItem(`${A}.overridden`))).toBeNull();
    expect(within(userRow).queryByText(`${A}.disabled`)).toBeNull();
  });

  it("marks overriding and disabled roles and lists their warnings as details", async () => {
    listing([
      { ...OVERRIDING, disabled: true, warnings: ["tools lists unknown tool nope"] },
      { ...USER, warnings: ["model is not known"] },
    ]);

    renderWithQueryClient(<AgentsSettingsView />);

    const row = await screen.findByTestId("agent-row-general");
    expect(within(row).getByText(metaItem(`${A}.overridden`))).toBeTruthy();
    expect(within(row).getByText(`${A}.disabled`)).toBeTruthy();
    expect(within(row).getByText("tools lists unknown tool nope")).toBeTruthy();
    expect(within(screen.getByTestId("agent-row-my-helper")).getByText("model is not known")).toBeTruthy();
  });

  it("shows Restore only for a role that overrides a built-in, and Remove only for other user roles", async () => {
    listing([BUILTIN, USER, OVERRIDING]);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    const builtinMenu = await openRowMenu(screen.getByTestId("agent-row-explore"));
    expect(builtinMenu).not.toContain(`${A}.actions.restore`);
    expect(builtinMenu).not.toContain(`${A}.actions.remove`);
    await closeRowMenu();

    const userMenu = await openRowMenu(screen.getByTestId("agent-row-my-helper"));
    expect(userMenu).not.toContain(`${A}.actions.restore`);
    expect(userMenu).toContain(`${A}.actions.remove`);
    await closeRowMenu();

    const overridingMenu = await openRowMenu(screen.getByTestId("agent-row-general"));
    expect(overridingMenu).toContain(`${A}.actions.restore`);
    expect(overridingMenu).not.toContain(`${A}.actions.remove`);
    await closeRowMenu();

    expect(screen.getAllByText(`${A}.actions.edit`)).toHaveLength(3);
  });

  it("shows each unreadable role file as a warning above the table", async () => {
    listing(
      [USER],
      [
        { path: "/roles/broken.md", field: "tools", reason: "must be a list" },
        { path: "/roles/empty.md", reason: "has no frontmatter" },
      ],
    );

    renderWithQueryClient(<AgentsSettingsView />);

    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(2);
    expect(alerts[0]?.textContent).toContain("/roles/broken.md");
    expect(alerts[0]?.textContent).toContain("tools must be a list");
    expect(alerts[1]?.textContent).toContain("/roles/empty.md");
    expect(alerts[1]?.textContent).toContain("has no frontmatter");
    expect(screen.getByText("my-helper")).toBeTruthy();
  });

  it("remove requires confirmation for a user role", async () => {
    listing([USER]);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    await chooseRowAction(`${A}.actions.remove`);

    expect(mocked.removeRole).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(`${A}.dialogs.remove.confirm`));

    await waitFor(() => expect(mocked.removeRole).toHaveBeenCalledWith({ name: "my-helper" }));
  });

  it("restore removes the user's file of a built-in role after confirmation", async () => {
    listing([OVERRIDING]);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("general");
    await chooseRowAction(`${A}.actions.restore`);

    expect(mocked.removeRole).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(`${A}.dialogs.restore.confirm`));

    await waitFor(() => expect(mocked.removeRole).toHaveBeenCalledWith({ name: "general" }));
  });

  it("reloads the roles after a remove", async () => {
    listing([USER]);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    listing([]);
    await chooseRowAction(`${A}.actions.remove`);
    fireEvent.click(screen.getByText(`${A}.dialogs.remove.confirm`));

    await waitFor(() => expect(screen.queryByText("my-helper")).toBeNull());
  });

  it("turns a role off by adding disabled to its file, guarded by the file it read", async () => {
    const content = "---\nname: my-helper\ndescription: My custom helper\n---\n# body\n";
    listing([USER]);
    mocked.roleDetail.mockResolvedValue({ name: "my-helper", source: "user", content });

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    await chooseRowAction(`${A}.actions.disable`);

    await waitFor(() =>
      expect(mocked.saveRole).toHaveBeenCalledWith({
        name: "my-helper",
        content: "---\nname: my-helper\ndescription: My custom helper\ndisabled: true\n---\n# body\n",
        expectedOriginalContent: content,
      }),
    );
    expect(mocked.roleDetail).toHaveBeenCalledWith({ name: "my-helper" });
  });

  it("turns a disabled role on by dropping disabled from its file", async () => {
    const content = "---\nname: my-helper\ndescription: My custom helper\ndisabled: true\nread_only: x\n---\n# body\n";
    listing([{ ...USER, disabled: true }]);
    mocked.roleDetail.mockResolvedValue({ name: "my-helper", source: "user", content });

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    await chooseRowAction(`${A}.actions.enable`);

    await waitFor(() =>
      expect(mocked.saveRole).toHaveBeenCalledWith({
        name: "my-helper",
        content: "---\nname: my-helper\ndescription: My custom helper\nread_only: x\n---\n# body\n",
        expectedOriginalContent: content,
      }),
    );
  });

  it("turning off a built-in role saves a user file of it", async () => {
    const content = "---\nname: explore\n---\n# shipped\n";
    listing([BUILTIN]);
    mocked.roleDetail.mockResolvedValue({ name: "explore", source: "builtin", content });

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("explore");
    await chooseRowAction(`${A}.actions.disable`);

    await waitFor(() =>
      expect(mocked.saveRole).toHaveBeenCalledWith({
        name: "explore",
        content: "---\nname: explore\ndisabled: true\n---\n# shipped\n",
        expectedOriginalContent: content,
      }),
    );
  });

  it("does not save when turning a role off cannot read its file", async () => {
    listing([USER]);
    mocked.roleDetail.mockRejectedValue(new Error("role file gone"));

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    await chooseRowAction(`${A}.actions.disable`);

    await waitFor(() => expect(mocked.roleDetail).toHaveBeenCalled());
    expect(mocked.saveRole).not.toHaveBeenCalled();
  });
});
