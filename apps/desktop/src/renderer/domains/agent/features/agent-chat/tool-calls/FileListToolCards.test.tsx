// @vitest-environment jsdom
import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentContentBlock, AgentMessage } from "../../../chat/types";
import { ToolCardFixture as AgentToolCallCard } from "./__tests__/toolCardFixtures";

type ToolCall = Extract<AgentContentBlock, { type: "toolCall" }>;

const call = (name: string, args: Record<string, unknown>): ToolCall => ({
  type: "toolCall",
  id: `tool-${name}`,
  name,
  arguments: args,
});

const result = (name: string, content: string): AgentMessage =>
  ({ id: `result-${name}`, role: "toolResult", toolCallId: `tool-${name}`, toolName: name, content }) as AgentMessage;

afterEach(cleanup);

describe("ls and find cards", () => {
  it("shows the directory ls listed, relative to the workspace, and its entries", () => {
    renderWithAppTheme(
      <AgentToolCallCard
        toolCall={call("ls", { path: "/repo/src" })}
        result={result("ls", "app/\nindex.ts")}
        workspacePath="/repo"
      />,
    );
    expect(screen.getByText("src")).toBeTruthy();
    expect(screen.queryByText(/"path"/)).toBeNull();
    fireEvent.click(screen.getByText("src"));
    expect(screen.getByText(/index\.ts/)).toBeTruthy();
  });

  it("shows the current directory for an ls without a path", () => {
    renderWithAppTheme(<AgentToolCallCard toolCall={call("ls", {})} />);
    expect(screen.getByText(".")).toBeTruthy();
  });

  it("shows the pattern find looked for and the directory it searched", () => {
    renderWithAppTheme(
      <AgentToolCallCard
        toolCall={call("find", { pattern: "**/*.go", path: "/repo/apps/cli" })}
        result={result("find", "main.go")}
        workspacePath="/repo"
      />,
    );
    expect(screen.getByText("**/*.go")).toBeTruthy();
    expect(screen.getByText("apps/cli")).toBeTruthy();
  });

  it("leaves out the scope of a find in the workspace root", () => {
    renderWithAppTheme(
      <AgentToolCallCard toolCall={call("find", { pattern: "*.md", path: "/repo" })} workspacePath="/repo" />,
    );
    expect(screen.getByText("*.md")).toBeTruthy();
    expect(screen.queryByText(".")).toBeNull();
  });
});
