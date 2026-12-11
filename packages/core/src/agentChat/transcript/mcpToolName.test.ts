import { describe, expect, it } from "vitest";
import { getMcpServerLabel, parseMcpToolName } from "./mcpToolName";

describe("parseMcpToolName", () => {
  it.each([
    ["mcp__docs__search", { server: "docs", tool: "search" }],
    ["mcp__open_computer_use__get_app_state", { server: "open_computer_use", tool: "get_app_state" }],
    ["mcp__docs__a__b", { server: "docs", tool: "a__b" }],
    ["mcp__docs__", null],
    ["mcp____search", null],
    ["mcp__docs", null],
    ["read", null],
  ])("reads %s", (name, want) => {
    expect(parseMcpToolName(name)).toEqual(want);
  });
});

describe("getMcpServerLabel", () => {
  it.each([
    ["claude_ai_Claude_Docs", "Claude Docs"],
    ["claude-artifacts", "claude-artifacts"],
    ["open_computer_use", "open computer use"],
    ["claude_ai_", "claude_ai_"],
  ])("names %s as %s", (server, label) => {
    expect(getMcpServerLabel(server)).toBe(label);
  });
});
