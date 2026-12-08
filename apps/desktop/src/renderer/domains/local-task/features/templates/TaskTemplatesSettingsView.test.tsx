// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  resetMockLocalTaskCatalogs,
  saveTemplatesMock,
  setMockTemplates,
} from "../../hooks/localTaskCatalogHooks.testUtils";
import { DEFAULT_LOCAL_TASK_TEMPLATE } from "../../state/localTaskTemplateStore";
import { TaskTemplatesSettingsView } from "./TaskTemplatesSettingsView";
import { MAX_CUSTOM_TEMPLATES, MAX_TEMPLATE_NAME_LENGTH } from "./templateCollection";

vi.mock("../../hooks/useLocalTaskCatalogs", async () => {
  return (await import("../../hooks/localTaskCatalogHooks.testUtils")).mockLocalTaskCatalogHooks;
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../task-create/DescriptionEditor", () => ({
  DescriptionEditor: ({
    ariaLabel,
    disabled,
    onChange,
    value,
  }: {
    ariaLabel: string;
    disabled: boolean;
    onChange: (markdown: string) => void;
    value: string;
  }) => (
    <textarea
      aria-label={ariaLabel}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      value={value}
    />
  ),
}));

const bug = { id: "bug", name: "Bug", content: "## Reproduction\n\n" };

function getRow(name: string) {
  return within(screen.getByRole("list", { name: "localTask.templates.settings.list" })).getByRole("listitem", {
    name,
  });
}

function getEditorDialog() {
  return screen.getByRole("dialog");
}

describe("TaskTemplatesSettingsView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMockTemplates({ templates: [DEFAULT_LOCAL_TASK_TEMPLATE, bug], agentDefaultId: "bug" });
  });

  afterEach(() => {
    cleanup();
    resetMockLocalTaskCatalogs();
  });

  it("lists the built-in and custom templates and marks the agent default", () => {
    render(<TaskTemplatesSettingsView />);

    const builtIn = getRow(DEFAULT_LOCAL_TASK_TEMPLATE.name);
    expect(within(builtIn).getByText("localTask.templates.builtIn")).toBeTruthy();
    expect(within(builtIn).getByRole("button", { name: "localTask.templates.view" })).toBeTruthy();
    expect(within(builtIn).queryByRole("button", { name: "common.actions.more" })).toBeNull();
    expect(within(getRow("Bug")).getByText("localTask.templates.agentDefault")).toBeTruthy();
  });

  it("opens the built-in template read-only", () => {
    render(<TaskTemplatesSettingsView />);

    fireEvent.click(
      within(getRow(DEFAULT_LOCAL_TASK_TEMPLATE.name)).getByRole("button", { name: "localTask.templates.view" }),
    );

    const dialog = getEditorDialog();
    expect(
      (within(dialog).getByRole("textbox", { name: "localTask.templates.content" }) as HTMLTextAreaElement).disabled,
    ).toBe(true);
    expect(within(dialog).queryByRole("button", { name: "localTask.templates.save" })).toBeNull();
  });

  it("creates a custom template", async () => {
    render(<TaskTemplatesSettingsView />);

    fireEvent.click(screen.getByRole("button", { name: "localTask.templates.add" }));
    const dialog = getEditorDialog();
    fireEvent.change(within(dialog).getAllByRole("textbox")[0] as HTMLElement, { target: { value: " Feature " } });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "localTask.templates.content" }), {
      target: { value: "## Goal\n\nShip it" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "localTask.templates.save" }));

    await waitFor(() => expect(saveTemplatesMock).toHaveBeenCalledTimes(1));
    expect(saveTemplatesMock.mock.calls[0]?.[0]).toEqual({
      templates: [
        DEFAULT_LOCAL_TASK_TEMPLATE,
        bug,
        { id: expect.any(String), name: "Feature", content: "## Goal\n\nShip it" },
      ],
      agentDefaultId: "bug",
    });
  });

  it("edits a custom template's name and content", async () => {
    render(<TaskTemplatesSettingsView />);

    fireEvent.click(within(getRow("Bug")).getByRole("button", { name: "localTask.templates.edit" }));
    const dialog = getEditorDialog();
    fireEvent.change(within(dialog).getAllByRole("textbox")[0] as HTMLElement, { target: { value: "Bug report" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "localTask.templates.save" }));

    await waitFor(() =>
      expect(saveTemplatesMock).toHaveBeenCalledWith({
        templates: [DEFAULT_LOCAL_TASK_TEMPLATE, { ...bug, name: "Bug report" }],
        agentDefaultId: "bug",
      }),
    );
  });

  it("shows a limit error without saving", () => {
    render(<TaskTemplatesSettingsView />);

    fireEvent.click(within(getRow("Bug")).getByRole("button", { name: "localTask.templates.edit" }));
    const dialog = getEditorDialog();
    fireEvent.change(within(dialog).getAllByRole("textbox")[0] as HTMLElement, {
      target: { value: "a".repeat(MAX_TEMPLATE_NAME_LENGTH + 1) },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "localTask.templates.save" }));

    expect(within(dialog).getByText("localTask.templates.errors.nameTooLong")).toBeTruthy();
    expect(saveTemplatesMock).not.toHaveBeenCalled();
  });

  it("shows a daemon save error in the editor", async () => {
    saveTemplatesMock.mockRejectedValueOnce(new Error("invalid task templates"));
    render(<TaskTemplatesSettingsView />);

    fireEvent.click(within(getRow("Bug")).getByRole("button", { name: "localTask.templates.edit" }));
    fireEvent.click(within(getEditorDialog()).getByRole("button", { name: "localTask.templates.save" }));

    expect(await within(getEditorDialog()).findByText("invalid task templates")).toBeTruthy();
  });

  it("deletes the agent-default template after confirmation and falls back to the built-in one", async () => {
    render(<TaskTemplatesSettingsView />);

    fireEvent.click(within(getRow("Bug")).getByRole("button", { name: "common.actions.more" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "localTask.templates.delete" }));
    expect(screen.getByRole("heading", { name: "localTask.templates.deleteTitle" })).toBeTruthy();
    expect(saveTemplatesMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "localTask.templates.confirmDelete" }));

    await waitFor(() =>
      expect(saveTemplatesMock).toHaveBeenCalledWith({
        templates: [DEFAULT_LOCAL_TASK_TEMPLATE],
        agentDefaultId: DEFAULT_LOCAL_TASK_TEMPLATE.id,
      }),
    );
  });

  it("sets any template as the agent default", async () => {
    render(<TaskTemplatesSettingsView />);

    fireEvent.click(
      within(getRow(DEFAULT_LOCAL_TASK_TEMPLATE.name)).getByRole("button", {
        name: "localTask.templates.setAgentDefault",
      }),
    );

    await waitFor(() =>
      expect(saveTemplatesMock).toHaveBeenCalledWith({
        templates: [DEFAULT_LOCAL_TASK_TEMPLATE, bug],
        agentDefaultId: DEFAULT_LOCAL_TASK_TEMPLATE.id,
      }),
    );
  });

  it("disables adding at the custom template limit", () => {
    const custom = Array.from({ length: MAX_CUSTOM_TEMPLATES }, (_, index) => ({
      id: `t${index}`,
      name: `T${index}`,
      content: "x",
    }));
    setMockTemplates({ templates: [DEFAULT_LOCAL_TASK_TEMPLATE, ...custom], agentDefaultId: "default" });
    render(<TaskTemplatesSettingsView />);

    expect((screen.getByRole("button", { name: "localTask.templates.add" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("localTask.templates.errors.tooMany")).toBeTruthy();
  });
});
