import { describe, expect, it } from "vitest";

import { summarizeToolArguments, summarizeToolCall } from "@/agentChat/toolSummary";

describe("summarizeToolArguments", () => {
  it("prefers the command or path, else the first text argument, on one line", () => {
    expect(summarizeToolArguments({ timeout: 5, command: "bun run\n  test" })).toBe("bun run test");
    expect(summarizeToolArguments({ limit: 3, text: "hello" })).toBe("hello");
    expect(summarizeToolArguments({ count: 1 })).toBe("");
    expect(summarizeToolArguments(null)).toBe("");
    expect(summarizeToolArguments({ path: "x".repeat(200) })).toHaveLength(120);
  });
});

describe("summarizeToolCall", () => {
  const toolCall = { id: "call", name: "TaskStop", arguments: { task_id: "b3q" } };

  it("names a Claude Code tool call by its card's subject, and any other by its arguments", () => {
    const renderer = { kind: "claudeTool", tool: "TaskStop", subject: "go\n test", detail: "", output: "" } as const;
    expect(summarizeToolCall({ renderer, toolCall })).toBe("go test");
    expect(summarizeToolCall({ renderer: { kind: "generic" }, toolCall })).toBe("b3q");
  });
});
