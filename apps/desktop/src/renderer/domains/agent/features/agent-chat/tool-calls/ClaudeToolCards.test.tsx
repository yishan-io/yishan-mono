// @vitest-environment jsdom
import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ToolCardFixture } from "./__tests__/toolCardFixtures";

afterEach(cleanup);

const question = {
  type: "toolCall",
  id: "ask",
  name: "AskUserQuestion",
  arguments: { questions: [{ question: "Which color?", header: "Color", options: [{ label: "Red" }] }] },
} as const;

function result(text: string, isError = false) {
  return { id: "r", role: "toolResult", toolName: "AskUserQuestion", content: text, isError, timestamp: 0 } as const;
}

describe("Claude Code tool cards", () => {
  it("shows an AskUserQuestion call as the question card with Claude's answer", () => {
    renderWithAppTheme(
      <ToolCardFixture
        toolCall={question}
        result={result('Your questions have been answered: "Which color?"="Red". You can now continue.')}
      />,
    );
    expect(screen.getByText("Which color?")).toBeTruthy();
    expect(screen.getByText("Red")).toBeTruthy();
  });

  it("shows a declined AskUserQuestion as cancelled", () => {
    renderWithAppTheme(
      <ToolCardFixture toolCall={question} result={result("The user declined to answer the questions.", true)} />,
    );
    expect(screen.getByText("agentChat.askUser.card.cancelled")).toBeTruthy();
  });

  it("shows an Agent call as the sub-agent card named by its type", () => {
    const call = {
      type: "toolCall",
      id: "agent",
      name: "Agent",
      arguments: { subagent_type: "Explore", description: "Find it", prompt: "Look for the config" },
    } as const;
    renderWithAppTheme(<ToolCardFixture toolCall={call} />);
    expect(screen.getByText("Explore")).toBeTruthy();
  });
});
