// @vitest-environment jsdom

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentSessionStore } from "../../state/agentSessionStore";
import { StartChatComposer } from "./StartChatComposer";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.getDefaultModel": async () => ({ provider: "", modelId: "" }),
    "agent.listModels": async () => ({
      agentKind: "claude",
      models: [
        { id: "opus", name: "Opus 5.5", reasoning: true },
        { id: "claude-opus-5-6", name: "Opus 5.6", reasoning: true },
      ],
      source: "cli",
      fetchedAt: 0,
      cacheExpiry: 0,
    }),
  })),
);

const initialState = agentSessionStore.getState();

afterEach(() => {
  cleanup();
  agentSessionStore.setState(initialState, true);
});

describe("StartChatComposer", () => {
  it("starts Claude Code with a model the CLI lists, starting from its default", async () => {
    renderWithQueryClient(<StartChatComposer workspaceId="workspace-1" cwd="/tmp/project" />);

    fireEvent.click(screen.getByRole("radio", { name: "launch.start.claudeCode" }));
    fireEvent.click(screen.getByRole("button", { name: "Anthropic/Default" }));
    fireEvent.click(await screen.findByRole("button", { name: "Opus 5.6" }));
    fireEvent.change(screen.getByRole("textbox", { name: "launch.start.message" }), { target: { value: "Plan it" } });
    fireEvent.click(screen.getByRole("button", { name: "agentChat.composer.submit" }));

    expect(Object.values(agentSessionStore.getState().sessions)).toMatchObject([
      { agent: "claude", initialPrompt: "Plan it", initialModel: { provider: "anthropic", id: "claude-opus-5-6" } },
    ]);
  });
});
