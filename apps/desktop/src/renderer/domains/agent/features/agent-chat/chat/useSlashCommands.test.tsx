import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useSlashCommands } from "./slashCommands";

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "skill.list": async () => ({ skills: [{ name: "write" }, { name: "brainstorm" }] }),
    "customize.agents.list": async () => ({ agents: [{ name: "builder" }, { name: "my-agent" }] }),
  })),
);

function Commands() {
  return (
    <p>
      {useSlashCommands()
        .map((command) => `${command.category} ${command.title}`)
        .join(", ")}
    </p>
  );
}

it("offers the installed skills and agents by name", async () => {
  renderWithQueryClient(<Commands />);

  expect(await screen.findByText("skill /brainstorm, skill /write, agent /builder, agent /my-agent")).toBeTruthy();
});
