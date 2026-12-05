import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentsSettingsView } from "./AgentsSettingsView";
import { selectAccess } from "./agentFields.testUtils";

const mocked = {
  listRoles: vi.fn(),
  saveRole: vi.fn(),
  listModels: vi.fn(),
  listTools: vi.fn(),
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
    "agentSession.listRoles": () => mocked.listRoles(),
    "agentSession.saveRole": (params) => mocked.saveRole(params),
    "agentSession.listModels": () => mocked.listModels(),
    "agentSession.listTools": () => mocked.listTools(),
  })),
);

const A = "settings.customize.agents";
const NAME_LABEL = `${A}.dialogs.create.nameLabel`;
const CONTENT_LABEL = `${A}.dialogs.contentLabel`;

function modelsOf(...ids: string[]) {
  return {
    models: ids.map((full) => {
      const [provider = "", ...rest] = full.split("/");
      return { provider, id: rest.join("/"), name: full, reasoning: true };
    }),
  };
}

async function openCreateDialog() {
  renderWithQueryClient(<AgentsSettingsView />);
  await screen.findByTestId("create-agent-button");
  fireEvent.click(screen.getByTestId("create-agent-button"));
}

function fillNameAndBody(name: string, body: string) {
  fireEvent.change(screen.getByLabelText(NAME_LABEL), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(CONTENT_LABEL), { target: { value: body } });
}

async function expectCreated(name: string, content: string) {
  await waitFor(() => expect(mocked.saveRole).toHaveBeenCalledWith({ name, content, create: true }));
}

describe("CreateAgentDialog", () => {
  beforeEach(() => {
    mocked.listRoles.mockResolvedValue({ roles: [], problems: [] });
    mocked.listTools.mockResolvedValue({ tools: [] });
    mocked.listModels.mockResolvedValue(modelsOf("anthropic/claude-sonnet-4-5", "anthropic/claude-opus-4-5"));
    mocked.saveRole.mockResolvedValue({ saved: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("suggests the tools the Yishan agent has", async () => {
    mocked.listTools.mockResolvedValue({
      tools: [
        { name: "read", description: "Read a file" },
        { name: "runtime_extension_tool", description: "From an extension" },
      ],
    });

    await openCreateDialog();
    const toolsInput = screen.getByLabelText(`${A}.dialogs.toolsLabel`);
    await waitFor(() => expect(mocked.listTools).toHaveBeenCalled());
    fireEvent.change(toolsInput, { target: { value: "runtime" } });

    expect(await screen.findByText("runtime_extension_tool")).toBeTruthy();
    expect(screen.queryByText("bash")).toBeNull();
  });

  it("accepts free-form tool names when the tool list cannot be loaded", async () => {
    mocked.listTools.mockRejectedValue(new Error("tools unavailable"));

    await openCreateDialog();
    const toolsInput = screen.getByLabelText(`${A}.dialogs.toolsLabel`);
    await waitFor(() => expect(mocked.listTools).toHaveBeenCalled());
    fireEvent.change(toolsInput, { target: { value: "custom_tool" } });
    fireEvent.keyDown(toolsInput, { key: "Enter", code: "Enter" });

    expect(screen.getByText("custom_tool")).toBeTruthy();
  });

  it("creates a role file from the name, description and prompt", async () => {
    await openCreateDialog();
    fireEvent.change(screen.getByLabelText(`${A}.dialogs.descriptionLabel`), { target: { value: "Does things" } });
    fillNameAndBody("new-helper", "## Steps\n1. Do\n");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    // Fields left empty are not written, and the prompt follows the frontmatter after a blank line.
    await expectCreated("new-helper", '---\nname: new-helper\ndescription: "Does things"\n---\n\n## Steps\n1. Do');
  });

  it("writes the chosen model and thinking level", async () => {
    mocked.listModels.mockResolvedValue({
      models: [{ provider: "anthropic", id: "claude-opus-4-5", name: "Claude Opus 4.5", reasoning: true }],
    });
    await openCreateDialog();
    fillNameAndBody("model-helper", "# body\n");
    fireEvent.click(screen.getByLabelText("agentChat.composer.selectModel"));
    fireEvent.click(await screen.findByText("Claude Opus 4.5"));
    fireEvent.click(screen.getByLabelText("agentChat.thinkingLevel.current"));
    fireEvent.click(await screen.findByText("agentChat.thinkingLevel.levels.high"));
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectCreated(
      "model-helper",
      "---\nname: model-helper\nmodel: anthropic/claude-opus-4-5\nthinking: high\n---\n\n# body",
    );
  });

  it("writes the tools typed into the tools editor", async () => {
    await openCreateDialog();
    fillNameAndBody("tool-helper", "# body\n");
    const toolsInput = screen.getByLabelText(`${A}.dialogs.toolsLabel`);
    for (const tool of ["read", "custom_tool"]) {
      fireEvent.change(toolsInput, { target: { value: tool } });
      fireEvent.keyDown(toolsInput, { key: "Enter", code: "Enter" });
    }
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectCreated("tool-helper", "---\nname: tool-helper\ntools:\n  - read\n  - custom_tool\n---\n\n# body");
  });

  it("writes the chosen access", async () => {
    await openCreateDialog();
    fillNameAndBody("reader", "# body\n");
    selectAccess("", "read");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectCreated("reader", "---\nname: reader\naccess: read\n---\n\n# body");
  });

  it("writes the limits as whole numbers and leaves them out when empty", async () => {
    await openCreateDialog();
    fillNameAndBody("bounded", "# body\n");
    fireEvent.change(screen.getByLabelText(`${A}.dialogs.maxTurnsLabel`), { target: { value: "30x" } });
    fireEvent.change(screen.getByLabelText(`${A}.dialogs.timeoutLabel`), { target: { value: "0" } });
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectCreated("bounded", "---\nname: bounded\nmax_turns: 30\n---\n\n# body");
  });

  it("requires a name and writes nothing without one", async () => {
    await openCreateDialog();
    fireEvent.change(screen.getByLabelText(CONTENT_LABEL), { target: { value: "# body\n" } });
    fireEvent.click(screen.getByTestId("dialog-submit"));

    expect(await screen.findByText(`${A}.errors.nameRequired`)).toBeTruthy();
    expect(mocked.saveRole).not.toHaveBeenCalled();
  });

  it("requires a prompt and writes nothing without one", async () => {
    await openCreateDialog();
    fireEvent.change(screen.getByLabelText(NAME_LABEL), { target: { value: "empty" } });
    fireEvent.click(screen.getByTestId("dialog-submit"));

    expect(await screen.findByText(`${A}.errors.contentRequired`)).toBeTruthy();
    expect(mocked.saveRole).not.toHaveBeenCalled();
  });

  it("keeps the daemon's error visible when the role cannot be created", async () => {
    mocked.saveRole.mockRejectedValue(new Error("role already exists"));

    await openCreateDialog();
    fillNameAndBody("dup", "# body\n");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    expect(await screen.findByText("role already exists")).toBeTruthy();
    expect(screen.getByLabelText(NAME_LABEL)).toBeTruthy();
  });

  it("groups openrouter ids with slashed model keys under OpenRouter", async () => {
    mocked.listModels.mockResolvedValue(
      modelsOf(
        "anthropic/claude-sonnet-4-5",
        "openrouter/anthropic/claude-opus-4.5",
        "openrouter/deepseek/deepseek-v4-flash-latest",
      ),
    );

    await openCreateDialog();
    fireEvent.click(screen.getByLabelText("agentChat.composer.selectModel"));

    // Slashes inside the model key must not split the provider: the first segment stays the provider.
    // The provider mark adds a matching svg <title>, so pick the non-title match.
    const openrouterOption = (await screen.findAllByText("OpenRouter")).find((element) => element.tagName !== "title");
    expect(openrouterOption).toBeTruthy();
    if (!openrouterOption) {
      return;
    }
    fireEvent.click(openrouterOption);
    expect(screen.getByText("anthropic/claude-opus-4.5")).toBeTruthy();
    expect(screen.getByText("deepseek/deepseek-v4-flash-latest")).toBeTruthy();
    expect(screen.queryByText("anthropic/claude-sonnet-4-5")).toBeNull();
  });
});
