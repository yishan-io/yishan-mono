import { describe, expect, it } from "vitest";

import { formatToolGroupSummary } from "@/agentChat/toolGroupSummary";

describe("formatToolGroupSummary", () => {
  it("counts each kind of call, one and many", () => {
    expect(
      formatToolGroupSummary([
        { key: "read", count: 2 },
        { key: "bash", count: 1 },
        { key: "used", count: 3, toolName: "github" },
      ]),
    ).toBe("2 files read · 1 command ran · 3 github calls");
  });

  it("says nothing for no calls and names an unknown tool", () => {
    expect(formatToolGroupSummary([])).toBe("");
    expect(formatToolGroupSummary([{ key: "used", count: 1 }])).toBe("1 tool call");
  });
});
