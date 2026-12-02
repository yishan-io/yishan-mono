import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithQueryClient } from "../../../../testUtils/renderWithQueryClient";
import { AgentsSettingsView } from "./AgentsSettingsView";

const mocked = {
  listAgentDefinitions: vi.fn(),
  getAgentDefinitionDetail: vi.fn(),
  createAgentDefinition: vi.fn(),
  updateAgentDefinition: vi.fn(),
  removeAgentDefinition: vi.fn(),
  restoreAgentDefinition: vi.fn(),
  listAgentModels: vi.fn(),
  listAvailableAgentTools: vi.fn(),
};

const AVAILABLE_MODELS = [
  { id: "anthropic/claude-sonnet-4-5", name: "Claude Sonnet 4.5" },
  { id: "anthropic/claude-opus-4-5", name: "Claude Opus 4.5" },
];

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
    "agent.listModels": () => mocked.listAgentModels(),
    "customize.agents.list": async () => ({ agents: await mocked.listAgentDefinitions() }),
    "customize.agents.detail": ({ name }: { name: string }) => mocked.getAgentDefinitionDetail(name),
    "customize.agents.create": (input: {
      name: string;
      description: string;
      content: string;
      model: string;
      thinking: string;
      tools: string[];
    }) => mocked.createAgentDefinition(input),
    "customize.agents.update": (input: { name: string; content: string }) => mocked.updateAgentDefinition(input),
    "customize.agents.remove": ({ name }: { name: string }) => mocked.removeAgentDefinition(name),
    "customize.agents.restore": ({ name }: { name: string }) => mocked.restoreAgentDefinition(name),
    "customize.tools.list": async () => ({ tools: await mocked.listAvailableAgentTools() }),
  })),
);

const OFFICIAL = {
  name: "general",
  description: "General-purpose sub-agent",
  model: "",
  thinking: "",
  tools: [],
  official: true,
};

const USER = {
  name: "my-helper",
  description: "My custom helper",
  model: "",
  thinking: "",
  tools: [],
  official: false,
};

const USER_CONTENT = "---\nname: my-helper\ndescription: My custom helper\n---\n# body\n";

describe("AgentDefinitionDialogsEdit", () => {
  beforeEach(() => {
    mocked.listAvailableAgentTools.mockResolvedValue([]);
    mocked.listAgentModels.mockResolvedValue({
      agentKind: "pi",
      models: AVAILABLE_MODELS,
      source: "test",
      fetchedAt: 0,
      cacheExpiry: 0,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("sends the original content and keeps a stale-save error visible", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({ ...USER, content: USER_CONTENT });
    mocked.updateAgentDefinition.mockRejectedValue(new Error("File changed; reopen the editor"));
    renderWithQueryClient(<AgentsSettingsView />);
    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));
    const body = await screen.findByLabelText("settings.customize.agents.dialogs.edit.contentLabel");
    fireEvent.change(body, { target: { value: "New prompt" } });
    fireEvent.click(screen.getByTestId("dialog-submit"));
    expect(await screen.findByText("File changed; reopen the editor")).toBeTruthy();
    expect(mocked.updateAgentDefinition).toHaveBeenCalledWith({
      name: "my-helper",
      content: expect.any(String),
      expectedOriginalContent: USER_CONTENT,
    });
  });

  it("loads runtime extension tools when the edit dialog mounts", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({ ...USER, content: USER_CONTENT });
    mocked.listAvailableAgentTools.mockResolvedValue(["runtime_extension_tool"]);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));
    const toolsInput = await screen.findByLabelText("settings.customize.agents.dialogs.toolsLabel");
    expect(screen.getByTestId("dialog-submit").textContent).toBe("common.actions.save");
    await waitFor(() => expect(mocked.listAvailableAgentTools).toHaveBeenCalled());
    fireEvent.change(toolsInput, { target: { value: "runtime" } });

    expect(await screen.findByText("runtime_extension_tool")).toBeTruthy();
  });

  it("refetches a changed catalog when the edit dialog remounts", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({ ...USER, content: USER_CONTENT });
    mocked.listAvailableAgentTools
      .mockResolvedValueOnce(["first_extension_tool"])
      .mockResolvedValueOnce(["updated_extension_tool"]);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));
    let toolsInput = await screen.findByLabelText("settings.customize.agents.dialogs.toolsLabel");
    await waitFor(() => expect(mocked.listAvailableAgentTools).toHaveBeenCalledTimes(1));
    fireEvent.change(toolsInput, { target: { value: "first" } });
    expect(await screen.findByText("first_extension_tool")).toBeTruthy();

    fireEvent.click(screen.getByText("common.actions.cancel"));
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));
    toolsInput = await screen.findByLabelText("settings.customize.agents.dialogs.toolsLabel");
    await waitFor(() => expect(mocked.listAvailableAgentTools).toHaveBeenCalledTimes(2));
    fireEvent.change(toolsInput, { target: { value: "updated" } });

    expect(await screen.findByText("updated_extension_tool")).toBeTruthy();
    expect(screen.queryByText("first_extension_tool")).toBeNull();
  });

  it("matches a provider-less frontmatter model to its real list entry", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...USER,
      content: "---\nname: my-helper\ndescription: My custom helper\nmodel: claude-sonnet-4-5\n---\n# body\n",
      model: "claude-sonnet-4-5",
      thinking: "",
    });
    mocked.listAgentModels.mockResolvedValue({
      agentKind: "pi",
      models: [
        { id: "anthropic/claude-sonnet-4-5", name: "anthropic/claude-sonnet-4-5" },
        { id: "openrouter/anthropic/claude-sonnet-4-5", name: "openrouter/anthropic/claude-sonnet-4-5" },
      ],
      source: "test",
      fetchedAt: 0,
      cacheExpiry: 0,
    });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);
    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));

    // The bare seeded value is displayed as the matched list entry under its
    // provider instead of a raw "Other / claude-sonnet-4-5" synthetic option.
    // The provider prefix is stripped from the display name, so the picker
    // shows "claude-sonnet-4-5" under "Anthropic" rather than the full id.
    // Note: with multiple entries sharing the model key, the first in list
    // order wins (anthropic sorts before openrouter), so this assertion pins
    // that ordering too.
    await screen.findByText("claude-sonnet-4-5");
    // Provider heading renders with the model list; wait for it (CI is slower).
    await screen.findByText("Anthropic");
    expect(screen.queryByText("Other")).toBeNull();

    // Saving without touching the selector keeps the bare frontmatter value
    // verbatim (the picker match is display-only).
    fireEvent.click(screen.getByTestId("dialog-submit"));
    await waitFor(() =>
      expect(mocked.updateAgentDefinition).toHaveBeenCalledWith({
        name: "my-helper",
        content: "---\nname: my-helper\ndescription: My custom helper\nmodel: claude-sonnet-4-5\n---\n# body\n",
        expectedOriginalContent:
          "---\nname: my-helper\ndescription: My custom helper\nmodel: claude-sonnet-4-5\n---\n# body\n",
      }),
    );
  });

  it("matches a prefixed frontmatter model to the deeper-prefixed list entry", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...USER,
      content: "---\nname: my-helper\ndescription: My custom helper\nmodel: anthropic/claude-sonnet-4-5\n---\n# body\n",
      model: "anthropic/claude-sonnet-4-5",
      thinking: "",
    });
    mocked.listAgentModels.mockResolvedValue({
      agentKind: "pi",
      models: [{ id: "openrouter/anthropic/claude-sonnet-4-5", name: "openrouter/anthropic/claude-sonnet-4-5" }],
      source: "test",
      fetchedAt: 0,
      cacheExpiry: 0,
    });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);
    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));

    // "anthropic/claude-sonnet-4-5" in the md file matches the openrouter
    // entry by model key, so the picker shows the real entry under OpenRouter.
    // The provider prefix is stripped from the display name, so the model
    // shows "anthropic/claude-sonnet-4-5" rather than the full
    // "openrouter/anthropic/claude-sonnet-4-5".
    await screen.findByText("anthropic/claude-sonnet-4-5");
    // The lobe ProviderMark adds an svg <title> with the same text, so the
    // provider name may match more than once.
    expect(screen.getAllByText("OpenRouter").length).toBeGreaterThan(0);
  });

  it("keeps an unmatched frontmatter model visible as the selected option", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...USER,
      content: "---\nname: my-helper\ndescription: My custom helper\nmodel: retired-model-xyz\n---\n# body\n",
      model: "retired-model-xyz",
      thinking: "",
    });
    mocked.listAgentModels.mockResolvedValue({
      agentKind: "pi",
      models: [{ id: "anthropic/claude-sonnet-4-5", name: "anthropic/claude-sonnet-4-5" }],
      source: "test",
      fetchedAt: 0,
      cacheExpiry: 0,
    });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);
    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));

    await screen.findByLabelText("settings.customize.agents.dialogs.edit.contentLabel");
    // A configured value that matches no fetched model stays visible as the
    // selected option (synthetic fallback) instead of "agentChat.composer.selectModel".
    expect(screen.queryByText("agentChat.composer.selectModel")).toBeNull();
    expect(screen.getByText("retired-model-xyz")).toBeTruthy();
  });

  it("warns and constrains cycling when the model does not support the chosen thinking level", async () => {
    const FLASH_MODEL = {
      id: "deepseek/deepseek-v4-flash",
      name: "DeepSeek V4 Flash",
      reasoning: true,
      thinkingLevelMap: { minimal: null, low: null, medium: null, high: "high", max: "max" },
    };
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...USER,
      content:
        "---\nname: my-helper\ndescription: My custom helper\nmodel: deepseek/deepseek-v4-flash\nthinking: medium\n---\n# body\n",
      model: "deepseek/deepseek-v4-flash",
      thinking: "medium",
    });
    mocked.listAgentModels.mockResolvedValue({
      agentKind: "pi",
      models: [FLASH_MODEL],
      source: "test",
      fetchedAt: 0,
      cacheExpiry: 0,
    });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);
    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));

    await screen.findByLabelText("settings.customize.agents.dialogs.edit.contentLabel");
    // The mismatch is surfaced and the supported set is listed once the models have loaded.
    expect(await screen.findByText("settings.customize.agents.dialogs.modelThinking.thinkingUnsupported")).toBeTruthy();
    expect(screen.getByText("settings.customize.agents.dialogs.modelThinking.supportedLevels")).toBeTruthy();

    // The dropdown hides unsupported levels; selecting a supported one
    // applies it directly.
    fireEvent.click(screen.getByLabelText("agentChat.thinkingLevel.current"));
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByText("Medium")).toBeNull();
    expect(within(menu).getByText("agentChat.thinkingLevel.levels.high")).toBeTruthy();
    fireEvent.click(within(menu).getByText("agentChat.thinkingLevel.levels.off"));
    expect(screen.getByLabelText("agentChat.thinkingLevel.current")).toBeTruthy();
  });

  it("editing folds the selector values into the frontmatter only when they change", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...USER,
      content: USER_CONTENT,
      model: "anthropic/claude-sonnet-4-5",
      thinking: "high",
    });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));

    await screen.findByLabelText("settings.customize.agents.dialogs.edit.contentLabel");
    // Change the thinking level (high -> xhigh) so the override must be written.
    fireEvent.click(screen.getByLabelText("agentChat.thinkingLevel.current"));
    fireEvent.click(await screen.findByText("agentChat.thinkingLevel.levels.xhigh"));
    fireEvent.click(screen.getByTestId("dialog-submit"));

    // Only the changed selector value is folded in — the untouched model stays
    // out of the frontmatter (the file remains authoritative for it).
    await waitFor(() =>
      expect(mocked.updateAgentDefinition).toHaveBeenCalledWith({
        name: "my-helper",
        content: "---\nname: my-helper\ndescription: My custom helper\nthinking: xhigh\n---\n# body\n",
        expectedOriginalContent: USER_CONTENT,
      }),
    );
  });

  it("editing without touching model/thinking keeps the frontmatter unchanged", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...USER,
      content: USER_CONTENT,
      model: "anthropic/claude-sonnet-4-5",
      thinking: "high",
    });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));

    await screen.findByLabelText("settings.customize.agents.dialogs.edit.contentLabel");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await waitFor(() =>
      expect(mocked.updateAgentDefinition).toHaveBeenCalledWith({
        name: "my-helper",
        content: USER_CONTENT,
        expectedOriginalContent: USER_CONTENT,
      }),
    );
  });

  it("editing description and tools rebuilds the frontmatter from the structured fields", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...USER,
      content: USER_CONTENT,
    });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));

    await screen.findByLabelText("settings.customize.agents.dialogs.edit.descriptionLabel");
    fireEvent.change(screen.getByLabelText("settings.customize.agents.dialogs.edit.descriptionLabel"), {
      target: { value: "Renamed helper" },
    });
    const toolsInput = screen.getByLabelText("settings.customize.agents.dialogs.toolsLabel");
    fireEvent.change(toolsInput, { target: { value: "read" } });
    fireEvent.keyDown(toolsInput, { key: "Enter", code: "Enter" });
    fireEvent.change(screen.getByLabelText("settings.customize.agents.dialogs.edit.contentLabel"), {
      target: { value: "# new body\n" },
    });
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await waitFor(() =>
      expect(mocked.updateAgentDefinition).toHaveBeenCalledWith({
        name: "my-helper",
        content: '---\nname: my-helper\ndescription: "Renamed helper"\ntools:\n  - read\n---\n\n# new body\n',
        expectedOriginalContent: USER_CONTENT,
      }),
    );
  });

  it("editing the body alone keeps the frontmatter verbatim", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...USER,
      content: "---\nname: my-helper\ndescription: Helper\nread_only: false\n---\n# old body\n",
    });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));

    await screen.findByLabelText("settings.customize.agents.dialogs.edit.contentLabel");
    fireEvent.change(screen.getByLabelText("settings.customize.agents.dialogs.edit.contentLabel"), {
      target: { value: "# new body\n" },
    });
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await waitFor(() =>
      expect(mocked.updateAgentDefinition).toHaveBeenCalledWith({
        name: "my-helper",
        content: "---\nname: my-helper\ndescription: Helper\nread_only: false\n---\n\n# new body\n",
        expectedOriginalContent: "---\nname: my-helper\ndescription: Helper\nread_only: false\n---\n# old body\n",
      }),
    );
  });

  it("editing an official agent shows the overwrite confirmation before saving", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([OFFICIAL]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...OFFICIAL,
      content: "---\nname: general\n---\n# shipped\n",
    });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("general");
    fireEvent.click(screen.getAllByText("settings.customize.agents.actions.edit")[0] as HTMLElement);

    // The markdown editor shows only the prompt body — never the frontmatter.
    const officialTextarea = await screen.findByLabelText("settings.customize.agents.dialogs.edit.contentLabel");
    expect((officialTextarea as HTMLTextAreaElement).value).toBe("# shipped\n");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    expect(mocked.updateAgentDefinition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("settings.customize.agents.dialogs.overwrite.confirm"));

    await waitFor(() =>
      expect(mocked.updateAgentDefinition).toHaveBeenCalledWith({
        name: "general",
        content: "---\nname: general\n---\n# shipped\n",
        expectedOriginalContent: "---\nname: general\n---\n# shipped\n",
      }),
    );
  });

  it("cancelling the overwrite confirmation does not save", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([OFFICIAL]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({
      ...OFFICIAL,
      content: "---\nname: general\n---\n# shipped\n",
    });

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("general");
    fireEvent.click(screen.getAllByText("settings.customize.agents.actions.edit")[0] as HTMLElement);
    await screen.findByLabelText("settings.customize.agents.dialogs.edit.contentLabel");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    fireEvent.click(screen.getAllByText("common.actions.cancel")[0] as HTMLElement);

    expect(mocked.updateAgentDefinition).not.toHaveBeenCalled();
    expect(screen.queryByText("settings.customize.agents.dialogs.overwrite.title")).toBeNull();
  });

  it("editing a user agent saves without an overwrite confirmation", async () => {
    mocked.listAgentDefinitions.mockResolvedValue([USER]);
    mocked.getAgentDefinitionDetail.mockResolvedValue({ ...USER, content: USER_CONTENT });
    mocked.updateAgentDefinition.mockResolvedValue(undefined);

    renderWithQueryClient(<AgentsSettingsView />);

    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText("settings.customize.agents.actions.edit"));

    const userTextarea = await screen.findByLabelText("settings.customize.agents.dialogs.edit.contentLabel");
    expect((userTextarea as HTMLTextAreaElement).value).toBe("# body\n");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await waitFor(() =>
      expect(mocked.updateAgentDefinition).toHaveBeenCalledWith({
        name: "my-helper",
        content: USER_CONTENT,
        expectedOriginalContent: USER_CONTENT,
      }),
    );
    expect(screen.queryByText("settings.customize.agents.dialogs.overwrite.title")).toBeNull();
  });
});
