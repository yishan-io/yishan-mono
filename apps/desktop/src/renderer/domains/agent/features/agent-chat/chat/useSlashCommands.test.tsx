import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { useSlashCommands } from "./slashCommands";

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
