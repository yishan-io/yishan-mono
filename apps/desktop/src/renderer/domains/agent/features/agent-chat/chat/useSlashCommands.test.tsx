import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { useSlashCommands } from "./slashCommands";

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "skill.list": async () => ({ skills: [{ name: "write" }, { name: "brainstorm" }] }),
    "agentSession.listSkills": async ({ cwd }) => ({ skills: [{ name: `review-${cwd}` }] }),
    "customize.agents.list": async () => ({ agents: [{ name: "builder" }, { name: "my-agent" }] }),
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
const open = (agent: "pi" | "ys") => agentSessionStore.getState().open({ workspaceId: "w", cwd: "repo", agent });

afterEach(() => {
  cleanup();
  agentSessionStore.setState(initialState, true);
});

it("offers the installed skills and agents by name in a pi chat", async () => {
  renderWithQueryClient(<Commands sessionId={open("pi")} />);

  expect(await screen.findByText("skill /brainstorm, skill /write, agent /builder, agent /my-agent")).toBeTruthy();
});

it("offers the subagent commands and the skills of the chat's folder in a Yishan agent chat", async () => {
  renderWithQueryClient(<Commands sessionId={open("ys")} />);

  expect(await screen.findByText("agent /agent, agent /agents, skill /review-repo")).toBeTruthy();
});
