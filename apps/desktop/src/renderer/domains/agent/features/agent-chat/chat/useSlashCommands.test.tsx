import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { cleanup, screen } from "@testing-library/react";
import type { AgentRoleInfo } from "@yishan-io/core/daemon/generated";
import { afterEach, expect, it, vi } from "vitest";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { useMentionSubagents, useSlashCommands } from "./slashCommands";

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.listSkills": async ({ cwd }) => ({ skills: [{ name: `review-${cwd}` }] }),
    "agentSession.listRoles": async () => ({
      roles: [role("explore", "Reads the code"), { ...role("plan", "Plans"), disabled: true }],
      problems: [],
    }),
  })),
);

function role(name: string, description: string): AgentRoleInfo {
  return { name, description, access: "read", source: "builtin" };
}

function Commands({ sessionId }: { sessionId: string }) {
  const commands = useSlashCommands(sessionId);
  const mentions = useMentionSubagents(sessionId);
  return <p>{[...commands, ...mentions].map((item) => `${item.category} ${item.title}`).join(", ")}</p>;
}

const initialState = agentSessionStore.getState();
const open = () => agentSessionStore.getState().open({ workspaceId: "w", cwd: "repo" });

afterEach(() => {
  cleanup();
  agentSessionStore.setState(initialState, true);
});

it("offers the skills of the chat's folder and its enabled subagent roles as mentions", async () => {
  renderWithQueryClient(<Commands sessionId={open()} />);

  expect(await screen.findByText("skill /review-repo, subagent @agent-explore")).toBeTruthy();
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

  renderWithQueryClient(<Commands sessionId={sessionId} />);

  expect(
    await screen.findByText("skill /shout, command /compact, command /context, subagent @agent-pirate"),
  ).toBeTruthy();
  agentChatStore.getState().removeSession(sessionId);
});
