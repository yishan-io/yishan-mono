import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SkillsSettingsView } from "./SkillsSettingsView";

const mocked = {
  listSkills: vi.fn(),
  addSkill: vi.fn(),
  removeSkill: vi.fn(),
  updateSkill: vi.fn(),
  updateAllSkills: vi.fn(),
};

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? key.replace("{{name}}", String(params.name)) : key),
  }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "skill.list": async () => ({ skills: await mocked.listSkills() }),
    "skill.add": ({ source }: { source: string }) => mocked.addSkill(source),
    "skill.remove": ({ name }: { name: string }) => mocked.removeSkill(name),
    "skill.update": ({ name }: { name: string }) => mocked.updateSkill(name),
    "skill.updateAll": () => mocked.updateAllSkills(),
  })),
);

const BUILTIN = {
  name: "delegating-task",
  description: "Start tasks",
  path: "/Users/test/.yishan/agent/builtin-skills/delegating-task/SKILL.md",
  kind: "builtin",
};

const GLOBAL = {
  name: "find-skills",
  description: "Find skills",
  path: "/Users/test/.agents/skills/find-skills/SKILL.md",
  kind: "global",
};

const USER = {
  name: "my-notes",
  description: "My notes",
  path: "/Users/test/.yishan/agent/skills/my-notes/SKILL.md",
  kind: "user",
};

/** Opens a row's "⋯" menu (the only one, unless a row is given) and returns the labels of its items. */
async function openRowMenu(row?: HTMLElement): Promise<string[]> {
  fireEvent.click((row ? within(row) : screen).getByRole("button", { name: "common.actions.more" }));
  return (await screen.findAllByRole("menuitem")).map((item) => item.textContent ?? "");
}

/** Chooses an action from a row's "⋯" menu (the only one, unless a row is given). */
async function chooseRowAction(label: string, row?: HTMLElement) {
  await openRowMenu(row);
  fireEvent.click(screen.getByRole("menuitem", { name: label }));
}

describe("SkillsSettingsView", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders built-in skills read-only, without their path", async () => {
    mocked.listSkills.mockResolvedValue([BUILTIN]);

    renderWithQueryClient(<SkillsSettingsView />);

    expect(await screen.findByText("delegating-task")).toBeTruthy();
    expect(screen.getByText(/Start tasks/)).toBeTruthy();
    expect(screen.queryByText(/builtin-skills/)).toBeNull();
    expect(screen.queryByText("settings.skills.actions.update")).toBeNull();
    expect(screen.queryByText("settings.skills.actions.remove")).toBeNull();
  });

  it("shows update/remove actions and the path of global skills", async () => {
    mocked.listSkills.mockResolvedValue([GLOBAL]);

    renderWithQueryClient(<SkillsSettingsView />);

    expect(await screen.findByText("find-skills")).toBeTruthy();
    expect(screen.getByText(`settings.skills.kinds.global: ${GLOBAL.path}`)).toBeTruthy();
    expect(await openRowMenu()).toEqual(["settings.skills.actions.update", "settings.skills.actions.remove"]);
  });

  it("shows the path of the agent home's skills without lifecycle actions", async () => {
    mocked.listSkills.mockResolvedValue([USER]);

    renderWithQueryClient(<SkillsSettingsView />);

    expect(await screen.findByText("my-notes")).toBeTruthy();
    expect(screen.getByText(`settings.skills.kinds.user: ${USER.path}`)).toBeTruthy();
    expect(screen.queryByText("settings.skills.actions.update")).toBeNull();
    expect(screen.queryByText("settings.skills.actions.remove")).toBeNull();
  });

  it("add dialog installs the entered skill source", async () => {
    mocked.listSkills.mockResolvedValue([BUILTIN]);
    mocked.addSkill.mockResolvedValue(undefined);

    renderWithQueryClient(<SkillsSettingsView />);

    await screen.findByText("delegating-task");
    fireEvent.click(screen.getByTestId("add-skill-button"));
    const input = screen.getByPlaceholderText("settings.skills.dialogs.add.placeholder");
    fireEvent.change(input, { target: { value: "owner/repo" } });
    fireEvent.click(screen.getByText("settings.skills.dialogs.add.install"));

    await waitFor(() => expect(mocked.addSkill).toHaveBeenCalledWith("owner/repo"));
  });

  it("remove requires confirmation before calling the command", async () => {
    mocked.listSkills.mockResolvedValue([GLOBAL]);

    renderWithQueryClient(<SkillsSettingsView />);

    await screen.findByText("find-skills");
    await chooseRowAction("settings.skills.actions.remove");

    expect(mocked.removeSkill).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("settings.skills.dialogs.remove.confirm"));

    await waitFor(() => expect(mocked.removeSkill).toHaveBeenCalledWith("find-skills"));
  });

  it("update calls the update command with the skill name", async () => {
    mocked.listSkills.mockResolvedValue([GLOBAL]);
    mocked.updateSkill.mockResolvedValue(undefined);

    renderWithQueryClient(<SkillsSettingsView />);

    await screen.findByText("find-skills");
    await chooseRowAction("settings.skills.actions.update");

    await waitFor(() => expect(mocked.updateSkill).toHaveBeenCalledWith("find-skills"));
  });

  it("update all calls the update-all command", async () => {
    mocked.listSkills.mockResolvedValue([BUILTIN]);
    mocked.updateAllSkills.mockResolvedValue(undefined);

    renderWithQueryClient(<SkillsSettingsView />);

    await screen.findByText("delegating-task");
    fireEvent.click(screen.getByText("settings.skills.actions.updateAll"));

    await waitFor(() => expect(mocked.updateAllSkills).toHaveBeenCalled());
  });
});
