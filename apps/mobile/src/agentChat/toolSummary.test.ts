import { describe, expect, it } from "vitest";

import { summarizeToolArguments } from "@/agentChat/toolSummary";

describe("summarizeToolArguments", () => {
  it("prefers the command or path, else the first text argument, on one line", () => {
    expect(summarizeToolArguments({ timeout: 5, command: "bun run\n  test" })).toBe("bun run test");
    expect(summarizeToolArguments({ limit: 3, text: "hello" })).toBe("hello");
    expect(summarizeToolArguments({ count: 1 })).toBe("");
    expect(summarizeToolArguments(null)).toBe("");
    expect(summarizeToolArguments({ path: "x".repeat(200) })).toHaveLength(120);
  });
});
