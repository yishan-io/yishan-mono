// @vitest-environment jsdom
import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { AgentToolCallCard } from "./AgentToolCallCard";
import { buildCallCard } from "./__tests__/toolCardFixtures";

afterEach(cleanup);

it.each(["bash", "read", "edit", "Agent", "grep", "memory_search", "web_fetch"])(
  "shows a %s call without its required arguments in the generic card",
  (name) => {
    renderWithAppTheme(<AgentToolCallCard {...buildCallCard(name)} />);
    expect(screen.getByText("agentChat.toolCard.labels.arguments")).toBeTruthy();
  },
);

it("picks the card from the renderer, not again from the tool name", () => {
  const card = buildCallCard("bash", { command: "echo hello" });
  renderWithAppTheme(<AgentToolCallCard {...card} renderer={{ kind: "generic" }} />);
  expect(screen.getByText("agentChat.toolCard.labels.arguments")).toBeTruthy();
});
