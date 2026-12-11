// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentContentBlock } from "../../../chat/types";
import { ToolCardFixture as AgentToolCallCard } from "./__tests__/toolCardFixtures";

afterEach(cleanup);

function call(name: string, args: Record<string, unknown>) {
  return { type: "toolCall", id: `tool-${name}`, name, arguments: args } as Extract<
    AgentContentBlock,
    { type: "toolCall" }
  >;
}

const STATE = 'App=com.apple.TextEdit (pid 1)\nWindow: "Untitled", App: TextEdit.\n0 standard window Untitled';

describe("AgentToolCallCard — MCP tools", () => {
  it("shows a computer-use call as what it did, in which app and window", () => {
    render(
      <AgentToolCallCard
        toolCall={call("mcp__open_computer_use__type_text", { app: "TextEdit", text: "Hello from ys." })}
        result={{ id: "r", role: "toolResult", toolName: "mcp__open_computer_use__type_text", content: STATE }}
      />,
    );

    const card = screen.getByTestId("computer-use-tool-card");
    expect(card.textContent).toContain('"Hello from ys."');
    expect(card.textContent).toContain("TextEdit · Untitled");

    fireEvent.click(card);
    expect(screen.getByText(/0 standard window Untitled/)).toBeTruthy();
  });

  it("shows another server's call as its server, tool and argument values, with a readable result", () => {
    const name = "mcp__claude_ai_Claude_Docs__search_docs";
    render(
      <AgentToolCallCard
        toolCall={call(name, { query: "auth", limit: 5 })}
        result={{ id: "r", role: "toolResult", toolName: name, content: '{"total":1}' }}
      />,
    );

    const card = screen.getByTestId("mcp-tool-card");
    expect(card.textContent).toContain("auth · 5");
    expect(card.textContent).toContain("Claude Docs · Search docs");

    fireEvent.click(card);
    expect(screen.getByText(/"total": 1/).textContent).toBe('{\n  "total": 1\n}');
  });
});
