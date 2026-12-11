// @vitest-environment jsdom
import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { cleanup, fireEvent, screen } from "@testing-library/react";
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

  it("limits the height of a long script when its Bash card is open", () => {
    const command = Array.from({ length: 100 }, (_, line) => `echo ${line}`).join("\n");
    renderWithAppTheme(
      <ToolCardFixture toolCall={{ type: "toolCall", id: "bash", name: "Bash", arguments: { command } }} />,
    );
    const script = screen.getByText(/echo 99/);
    expect(getComputedStyle(script).whiteSpace).toBe("nowrap");

    fireEvent.click(script);
    expect(getComputedStyle(script).maxHeight).toBe("200px");
    expect(getComputedStyle(script).overflow).toBe("auto");
  });

  describe("ToolSearch", () => {
    const search = (query?: string, isStreaming = false) =>
      ({ type: "toolCall", id: "search", name: "ToolSearch", arguments: query ? { query } : {}, isStreaming }) as const;

    it("names the tools it loads, and lists the matches when expanded", () => {
      const matches = ["mcp__yishan__memory_search", "mcp__yishan__task_read"];
      renderWithAppTheme(
        <ToolCardFixture
          toolCall={search(`select:${matches.join(",")}`)}
          result={{ ...result(""), details: { matches, total_deferred_tools: 85 } }}
        />,
      );
      expect(screen.getByText("agentChat.toolCard.actions.loadTools")).toBeTruthy();
      expect(screen.queryByText("agentChat.toolCard.labels.arguments")).toBeNull();
      fireEvent.click(screen.getByText("memory_search, task_read"));
      expect(screen.getByText(/mcp__yishan__memory_search\s+mcp__yishan__task_read/)).toBeTruthy();
    });

    it("shows the keywords it searches for, and the text of a search that found nothing", () => {
      renderWithAppTheme(
        <ToolCardFixture
          toolCall={search("+slack send")}
          result={{ ...result("No matching deferred tools found"), details: { matches: [] } }}
        />,
      );
      expect(screen.getByText("agentChat.toolCard.actions.searchTools")).toBeTruthy();
      expect(screen.getByText("+slack send")).toBeTruthy();
      expect(screen.getByText("No matching deferred tools found")).toBeTruthy();
    });

    it("has nothing to expand while its query is still streaming", () => {
      renderWithAppTheme(<ToolCardFixture toolCall={search(undefined, true)} />);
      expect(screen.getByText("agentChat.toolCard.actions.searchTools")).toBeTruthy();
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("shows the error of a failed call", () => {
      renderWithAppTheme(<ToolCardFixture toolCall={search("select:WebSearch")} result={result("Timed out", true)} />);
      expect(screen.getByText("WebSearch")).toBeTruthy();
      expect(screen.getByText("Timed out")).toBeTruthy();
      expect(screen.getByLabelText("agentChat.toolCard.failed")).toBeTruthy();
    });
  });
});
