import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { AgentRoleDefinition, AgentRoleInfo } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentsSettingsView } from "./AgentsSettingsView";
import { selectAccess } from "./agentFields.testUtils";

const mocked = {
  listRoles: vi.fn(),
  roleDetail: vi.fn(),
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
    "agentSession.roleDetail": (params) => mocked.roleDetail(params),
    "agentSession.saveRole": (params) => mocked.saveRole(params),
    "agentSession.listModels": () => mocked.listModels(),
    "agentSession.listTools": () => mocked.listTools(),
  })),
);

const A = "settings.customize.agents";
const CONTENT_LABEL = `${A}.dialogs.contentLabel`;

const BUILTIN: AgentRoleInfo = { name: "general", description: "General role", access: "write", source: "builtin" };
const USER: AgentRoleInfo = { name: "my-helper", description: "My custom helper", access: "write", source: "user" };

const USER_CONTENT = "---\nname: my-helper\ndescription: My custom helper\n---\n# body\n";

function detailOf(role: AgentRoleInfo, content: string, extra: Partial<AgentRoleDefinition> = {}) {
  return {
    name: role.name,
    source: role.source,
    description: role.description,
    model: "",
    thinking: "",
    access: "",
    content,
    ...extra,
  };
}

function modelsOf(...ids: string[]) {
  return {
    models: ids.map((full) => {
      const [provider = "", ...rest] = full.split("/");
      return { provider, id: rest.join("/"), name: full, reasoning: true };
    }),
  };
}

/** Lists one role and opens its editor. */
async function openEditor(role: AgentRoleInfo, definition: AgentRoleDefinition) {
  mocked.listRoles.mockResolvedValue({ roles: [role], problems: [] });
  mocked.roleDetail.mockResolvedValue(definition);
  renderWithQueryClient(<AgentsSettingsView />);
  await screen.findByText(role.name);
  fireEvent.click(screen.getByText(`${A}.actions.edit`));
  await screen.findByLabelText(CONTENT_LABEL);
}

async function expectSaved(name: string, content: string, expectedOriginalContent: string) {
  await waitFor(() => expect(mocked.saveRole).toHaveBeenCalledWith({ name, content, expectedOriginalContent }));
}

describe("EditAgentDialog", () => {
  beforeEach(() => {
    mocked.listTools.mockResolvedValue({ tools: [] });
    mocked.listModels.mockResolvedValue(modelsOf("anthropic/claude-sonnet-4-5", "anthropic/claude-opus-4-5"));
    mocked.saveRole.mockResolvedValue({ saved: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("sends the original content and keeps a stale-save error visible", async () => {
    mocked.saveRole.mockRejectedValue(new Error("File changed; reopen the editor"));
    await openEditor(USER, detailOf(USER, USER_CONTENT));

    fireEvent.change(screen.getByLabelText(CONTENT_LABEL), { target: { value: "New prompt" } });
    fireEvent.click(screen.getByTestId("dialog-submit"));

    expect(await screen.findByText("File changed; reopen the editor")).toBeTruthy();
    expect(mocked.saveRole).toHaveBeenCalledWith({
      name: "my-helper",
      content: expect.any(String),
      expectedOriginalContent: USER_CONTENT,
    });
    expect(screen.getByLabelText(CONTENT_LABEL)).toBeTruthy();
  });

  it("shows the error when the role file cannot be read", async () => {
    mocked.listRoles.mockResolvedValue({ roles: [USER], problems: [] });
    mocked.roleDetail.mockRejectedValue(new Error("role file gone"));
    renderWithQueryClient(<AgentsSettingsView />);
    await screen.findByText("my-helper");
    fireEvent.click(screen.getByText(`${A}.actions.edit`));

    expect(await screen.findByText("role file gone")).toBeTruthy();
    expect((screen.getByTestId("dialog-submit") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the problem found in the role file", async () => {
    await openEditor(USER, detailOf(USER, USER_CONTENT, { problem: "tools must be a list" }));

    expect(screen.getByText("tools must be a list")).toBeTruthy();
  });

  it("suggests the tools the Yishan agent has", async () => {
    mocked.listTools.mockResolvedValue({
      tools: [
        { name: "read", description: "Read a file" },
        { name: "runtime_extension_tool", description: "From an extension" },
      ],
    });
    await openEditor(USER, detailOf(USER, USER_CONTENT));

    const toolsInput = screen.getByLabelText(`${A}.dialogs.toolsLabel`);
    await waitFor(() => expect(mocked.listTools).toHaveBeenCalled());
    fireEvent.change(toolsInput, { target: { value: "runtime" } });

    expect(await screen.findByText("runtime_extension_tool")).toBeTruthy();
    expect(screen.queryByText("read")).toBeNull();
  });

  it("shows the role's own tools as chips", async () => {
    const content = "---\nname: my-helper\ntools:\n  - read\n  - grep\n---\n# body\n";
    await openEditor(USER, detailOf(USER, content, { tools: ["read", "grep"] }));

    expect(screen.getByText("read")).toBeTruthy();
    expect(screen.getByText("grep")).toBeTruthy();
  });

  it("matches a provider-less frontmatter model to its real list entry", async () => {
    const content = "---\nname: my-helper\ndescription: My custom helper\nmodel: claude-sonnet-4-5\n---\n# body\n";
    mocked.listModels.mockResolvedValue(
      modelsOf("anthropic/claude-sonnet-4-5", "openrouter/anthropic/claude-sonnet-4-5"),
    );
    await openEditor(USER, detailOf(USER, content, { model: "claude-sonnet-4-5" }));

    // The bare value shows as the matched entry under its provider, not as a synthetic "Other" one.
    // With several entries sharing the model key the first in list order wins.
    await screen.findByText("claude-sonnet-4-5");
    await screen.findByText("Anthropic");
    expect(screen.queryByText("Other")).toBeNull();

    // The picker match is display-only: saving untouched keeps the bare value verbatim.
    fireEvent.click(screen.getByTestId("dialog-submit"));
    await expectSaved("my-helper", content, content);
  });

  it("matches a prefixed frontmatter model to the deeper-prefixed list entry", async () => {
    const content = "---\nname: my-helper\nmodel: anthropic/claude-sonnet-4-5\n---\n# body\n";
    mocked.listModels.mockResolvedValue(modelsOf("openrouter/anthropic/claude-sonnet-4-5"));
    await openEditor(USER, detailOf(USER, content, { model: "anthropic/claude-sonnet-4-5" }));

    // Matched by model key, so the picker shows the real entry under OpenRouter.
    await screen.findByText("anthropic/claude-sonnet-4-5");
    // The provider mark adds an svg <title> with the same text, so the name may match more than once.
    expect(screen.getAllByText("OpenRouter").length).toBeGreaterThan(0);
  });

  it("keeps an unmatched frontmatter model visible as the selected option", async () => {
    const content = "---\nname: my-helper\nmodel: retired-model-xyz\n---\n# body\n";
    mocked.listModels.mockResolvedValue(modelsOf("anthropic/claude-sonnet-4-5"));
    await openEditor(USER, detailOf(USER, content, { model: "retired-model-xyz" }));

    expect(screen.queryByText("agentChat.composer.selectModel")).toBeNull();
    expect(screen.getByText("retired-model-xyz")).toBeTruthy();
  });

  it("says which thinking level applies when the role leaves it empty", async () => {
    const hint = `${A}.dialogs.modelThinking`;
    await openEditor(USER, detailOf(USER, USER_CONTENT));
    expect(screen.getByText(`${hint}.parentDefault`)).toBeTruthy();
    cleanup();

    const content = "---\nname: my-helper\nmodel: anthropic/claude-sonnet-4-5\n---\n# body\n";
    await openEditor(USER, detailOf(USER, content, { model: "anthropic/claude-sonnet-4-5" }));
    expect(screen.getByText(`${hint}.modelDefault`)).toBeTruthy();
    expect(screen.queryByText(`${hint}.parentDefault`)).toBeNull();
  });

  it("folds only the changed selector value into the frontmatter", async () => {
    await openEditor(USER, detailOf(USER, USER_CONTENT, { model: "anthropic/claude-sonnet-4-5", thinking: "high" }));

    fireEvent.click(screen.getByLabelText("agentChat.thinkingLevel.current"));
    fireEvent.click(await screen.findByText("agentChat.thinkingLevel.levels.xhigh"));
    fireEvent.click(screen.getByTestId("dialog-submit"));

    // The untouched model stays out of the frontmatter: the file remains authoritative for it.
    await expectSaved(
      "my-helper",
      "---\nname: my-helper\ndescription: My custom helper\nthinking: xhigh\n---\n# body\n",
      USER_CONTENT,
    );
  });

  it("saving without touching a field keeps the file unchanged", async () => {
    await openEditor(USER, detailOf(USER, USER_CONTENT, { model: "anthropic/claude-sonnet-4-5", thinking: "high" }));

    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectSaved("my-helper", USER_CONTENT, USER_CONTENT);
  });

  it("rebuilds the frontmatter from the changed description and tools", async () => {
    await openEditor(USER, detailOf(USER, USER_CONTENT));

    fireEvent.change(screen.getByLabelText(`${A}.dialogs.descriptionLabel`), { target: { value: "Renamed helper" } });
    const toolsInput = screen.getByLabelText(`${A}.dialogs.toolsLabel`);
    fireEvent.change(toolsInput, { target: { value: "read" } });
    fireEvent.keyDown(toolsInput, { key: "Enter", code: "Enter" });
    fireEvent.change(screen.getByLabelText(CONTENT_LABEL), { target: { value: "# new body\n" } });
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectSaved(
      "my-helper",
      '---\nname: my-helper\ndescription: "Renamed helper"\ntools:\n  - read\n---\n\n# new body\n',
      USER_CONTENT,
    );
  });

  it("editing the body alone keeps the frontmatter verbatim", async () => {
    const content = "---\nname: my-helper\ndescription: Helper\nread_only: false\n---\n# old body\n";
    await openEditor(USER, detailOf(USER, content));

    fireEvent.change(screen.getByLabelText(CONTENT_LABEL), { target: { value: "# new body\n" } });
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectSaved(
      "my-helper",
      "---\nname: my-helper\ndescription: Helper\nread_only: false\n---\n\n# new body\n",
      content,
    );
  });

  it("writes a chosen access into the frontmatter", async () => {
    await openEditor(USER, detailOf(USER, USER_CONTENT, { access: "" }));

    selectAccess("", "read");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectSaved(
      "my-helper",
      "---\nname: my-helper\ndescription: My custom helper\naccess: read\n---\n# body\n",
      USER_CONTENT,
    );
  });

  it("changes a declared access in place", async () => {
    const content = "---\nname: my-helper\naccess: read\ndescription: My custom helper\n---\n# body\n";
    await openEditor(USER, detailOf(USER, content, { access: "read" }));

    selectAccess("read", "write");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectSaved(
      "my-helper",
      "---\nname: my-helper\naccess: write\ndescription: My custom helper\n---\n# body\n",
      content,
    );
  });

  it("drops the access line when it is set back to inferred", async () => {
    const content = "---\nname: my-helper\ndescription: My custom helper\naccess: write\n---\n# body\n";
    await openEditor(USER, detailOf(USER, content, { access: "write" }));

    selectAccess("write", "");
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectSaved("my-helper", USER_CONTENT, content);
  });

  it("shows the limits and drops one that is cleared", async () => {
    const content =
      "---\nname: my-helper\ndescription: My custom helper\nmax_turns: 30\ntimeout_seconds: 600\n---\n# body\n";
    await openEditor(USER, detailOf(USER, content, { maxTurns: 30, timeoutSeconds: 600 }));

    const turns = screen.getByLabelText(`${A}.dialogs.maxTurnsLabel`) as HTMLInputElement;
    expect(turns.value).toBe("30");
    fireEvent.change(turns, { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(`${A}.dialogs.timeoutLabel`), { target: { value: "900" } });
    fireEvent.click(screen.getByTestId("dialog-submit"));

    const saved = "---\nname: my-helper\ndescription: My custom helper\ntimeout_seconds: 900\n---\n# body\n";
    await expectSaved("my-helper", saved, content);
  });

  it("editing a built-in role shows the overwrite confirmation before saving", async () => {
    const content = "---\nname: general\n---\n# shipped\n";
    await openEditor(BUILTIN, detailOf(BUILTIN, content));

    // The editor shows only the prompt body, never the frontmatter.
    expect((screen.getByLabelText(CONTENT_LABEL) as HTMLTextAreaElement).value).toBe("# shipped\n");
    expect(screen.getByText(`${A}.dialogs.edit.officialHint`)).toBeTruthy();
    fireEvent.click(screen.getByTestId("dialog-submit"));

    expect(mocked.saveRole).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(`${A}.dialogs.overwrite.confirm`));

    await expectSaved("general", content, content);
  });

  it("cancelling the overwrite confirmation does not save", async () => {
    await openEditor(BUILTIN, detailOf(BUILTIN, "---\nname: general\n---\n# shipped\n"));
    fireEvent.click(screen.getByTestId("dialog-submit"));

    fireEvent.click(screen.getAllByText("common.actions.cancel")[0] as HTMLElement);

    expect(mocked.saveRole).not.toHaveBeenCalled();
    expect(screen.queryByText(`${A}.dialogs.overwrite.title`)).toBeNull();
  });

  it("editing a user role saves without an overwrite confirmation", async () => {
    await openEditor(USER, detailOf(USER, USER_CONTENT));

    expect((screen.getByLabelText(CONTENT_LABEL) as HTMLTextAreaElement).value).toBe("# body\n");
    expect(screen.queryByText(`${A}.dialogs.edit.officialHint`)).toBeNull();
    fireEvent.click(screen.getByTestId("dialog-submit"));

    await expectSaved("my-helper", USER_CONTENT, USER_CONTENT);
    expect(screen.queryByText(`${A}.dialogs.overwrite.title`)).toBeNull();
  });
});
