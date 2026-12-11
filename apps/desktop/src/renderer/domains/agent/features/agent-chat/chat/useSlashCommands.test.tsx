import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { useMentionSubagents, useSlashCommands } from "./slashCommands";

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.listSkills": async ({ cwd }) => ({ skills: [{ name: `review-${cwd}` }] }),
  })),
);

function Commands({ sessionId }: { sessionId: string }) {
  return (
    <p>
      {useSlashCommands(sessionId)
        .map((command) => `${command.category} ${command.title}`)
        .join(", ")}
    </p>
  );
}

const initialState = agentSessionStore.getState();
const open = () => agentSessionStore.getState().open({ workspaceId: "w", cwd: "repo" });

afterEach(() => {
  cleanup();
  agentSessionStore.setState(initialState, true);
});

it("offers the subagent commands and the skills of the chat's folder", async () => {
  renderWithQueryClient(<Commands sessionId={open()} />);

  expect(await screen.findByText("agent /agent, agent /agents, skill /review-repo")).toBeTruthy();
});

it("offers a Claude chat's own commands, custom ones first, and its subagents as mentions", async () => {
  const sessionId = agentSessionStore.getState().open({ workspaceId: "w", cwd: "repo", agent: "claude" });
  agentChatStore.getState().initSession(sessionId, sessionId);
  agentChatStore.getState().setAgentCatalog(sessionId, {
    commands: [
      { name: "context", description: "Show context", builtin: true },
      { name: "shout", description: "Shout (project)", argumentHint: "<text>" },
      { name: "compact", description: "Compact", argumentHint: "<instructions>", builtin: true },
    ],
    subagents: [{ name: "pirate", description: "Talks like a pirate" }],
  });
  function Mentions() {
    const commands = useSlashCommands(sessionId);
    const mentions = useMentionSubagents(sessionId);
    return <p>{[...commands, ...mentions].map((item) => `${item.category} ${item.title}`).join(", ")}</p>;
  }

  renderWithQueryClient(<Mentions />);

  expect(
    await screen.findByText("skill /shout, command /compact, command /context, subagent @agent-pirate"),
  ).toBeTruthy();
  agentChatStore.getState().removeSession(sessionId);
});
