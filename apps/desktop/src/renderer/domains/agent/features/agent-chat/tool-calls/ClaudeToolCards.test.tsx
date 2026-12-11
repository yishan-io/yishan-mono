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

  describe("one-line cards", () => {
    const call = (name: string, args: Record<string, unknown>, isStreaming = false) =>
      ({ type: "toolCall", id: "call", name, arguments: args, isStreaming }) as const;
    const isOpen = () => screen.queryByTestId("tool-chevron-down") !== null;

    it("shows the task id of a TaskStop, then the command it stopped", () => {
      const stop = call("TaskStop", { task_id: "b3q" });
      const view = renderWithAppTheme(<ToolCardFixture toolCall={stop} />);
      expect(screen.getByText("agentChat.toolCard.actions.stopBackgroundTask")).toBeTruthy();
      expect(screen.getByText("b3q")).toBeTruthy();
      expect(screen.queryByRole("button")).toBeNull();

      const text = JSON.stringify({ message: "Stopped task: b3q", task_id: "b3q", command: "go test ./..." });
      view.rerender(<ToolCardFixture toolCall={stop} result={result(text)} />);
      expect(screen.queryByText("b3q")).toBeNull();
      expect(getComputedStyle(screen.getByText("go test ./...")).whiteSpace).toBe("nowrap");
      expect(screen.getByText("Stopped task: b3q")).toBeTruthy();
    });

    it.each([
      ["Skill", { skill: "run", args: "the desktop app" }, "useSkill", "run", "arguments", "the desktop app"],
      [
        "SendMessage",
        { to: "a9", summary: "Use JSON", message: "Change it" },
        "sendMessage",
        "Use JSON",
        "message",
        "Change it",
      ],
      [
        "Monitor",
        { description: "CI checks", command: "gh pr checks" },
        "monitor",
        "CI checks",
        "command",
        "gh pr checks",
      ],
    ])("names what a %s call is about, with the rest when expanded", (name, args, action, subject, label, detail) => {
      renderWithAppTheme(<ToolCardFixture toolCall={call(name, args)} />);
      expect(screen.getByText(`agentChat.toolCard.actions.${action}`)).toBeTruthy();
      expect(isOpen()).toBe(false);

      fireEvent.click(screen.getByText(subject));
      expect(isOpen()).toBe(true);
      expect(screen.getByText(`agentChat.toolCard.labels.${label}`)).toBeTruthy();
      expect(screen.getByText(detail)).toBeTruthy();
    });

    it("lists the links a WebSearch found", async () => {
      const text = 'Links: [{"title":"Example","url":"https://example.com/page"}]\n\nA summary.';
      renderWithAppTheme(<ToolCardFixture toolCall={call("WebSearch", { query: "idle" })} result={result(text)} />);
      expect(screen.getByText("idle")).toBeTruthy();
      const link = await screen.findByText("Example", { selector: "a" });
      expect(link.getAttribute("href")).toBe("https://example.com/page");
    });

    it.each([
      ["TaskStop", { task_id: "b3q" }],
      ["WebSearch", { query: "idle" }],
      ["Monitor", { command: "sleep 1" }],
      ["Monitor", {}],
    ])("shows the error of a failed %s call with %j", (name, args) => {
      renderWithAppTheme(<ToolCardFixture toolCall={call(name, args)} result={result("It went wrong", true)} />);
      expect(screen.getByText("It went wrong")).toBeTruthy();
      expect(screen.getByLabelText("agentChat.toolCard.failed")).toBeTruthy();
    });

    it("has nothing to expand while the arguments are still streaming", () => {
      renderWithAppTheme(<ToolCardFixture toolCall={call("Skill", {}, true)} />);
      expect(screen.getByText("agentChat.toolCard.actions.useSkill")).toBeTruthy();
      expect(screen.queryByRole("button")).toBeNull();
    });
  });

  it("keeps a tool without a card of its own on one line until it is opened", () => {
    const toolCall = { type: "toolCall", id: "new", name: "NewTool", arguments: { target: "thing" } } as const;
    renderWithAppTheme(<ToolCardFixture toolCall={toolCall} result={result("done")} />);
    expect(screen.getByText("NewTool")).toBeTruthy();
    expect(getComputedStyle(screen.getByText("thing")).whiteSpace).toBe("nowrap");
    const isHidden = () => screen.getByText(/"target": "thing"/).closest(".MuiCollapse-hidden") !== null;
    expect(isHidden()).toBe(true);
    fireEvent.click(screen.getByText("NewTool"));
    expect(isHidden()).toBe(false);
  });
});
