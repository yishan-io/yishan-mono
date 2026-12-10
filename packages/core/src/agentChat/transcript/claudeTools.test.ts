import { describe, expect, it } from "vitest";
import { normalizeClaudeToolCall } from "./claudeTools";

type Call = { name: string; arguments: Record<string, unknown> };

describe("normalizeClaudeToolCall", () => {
  it("maps Claude's file tools to the Yishan cards with a path", () => {
    expect(normalizeClaudeToolCall({ name: "Read", arguments: { file_path: "/r/a.ts", offset: 2 } })).toEqual({
      name: "read",
      arguments: { file_path: "/r/a.ts", offset: 2, path: "/r/a.ts" },
    });
    expect(normalizeClaudeToolCall({ name: "Edit", arguments: { file_path: "/r/a.ts" } }).name).toBe("edit");
    expect(normalizeClaudeToolCall({ name: "Write", arguments: { file_path: "/r/a.ts" } }).name).toBe("write");
  });

  it("maps shell and search tools", () => {
    expect(normalizeClaudeToolCall({ name: "Bash", arguments: { command: "ls" } }).name).toBe("bash");
    expect(normalizeClaudeToolCall({ name: "Grep", arguments: { pattern: "x" } }).name).toBe("grep");
    expect(normalizeClaudeToolCall({ name: "Glob", arguments: { pattern: "*.ts" } }).name).toBe("find");
  });

  it("maps Agent, AskUserQuestion and WebFetch to the Yishan cards", () => {
    expect(normalizeClaudeToolCall({ name: "Agent", arguments: { subagent_type: "Explore", prompt: "p" } })).toEqual({
      name: "Agent",
      arguments: { subagent_type: "Explore", prompt: "p", agent: "Explore" },
    });
    expect(normalizeClaudeToolCall<Call>({ name: "Task", arguments: { prompt: "p" } }).arguments.agent).toBe(
      "general-purpose",
    );
    const ask = normalizeClaudeToolCall<Call>({
      name: "AskUserQuestion",
      arguments: { questions: [{ question: "Color?" }, { question: "Size?" }] },
    });
    expect(ask.name).toBe("ask_user");
    expect(ask.arguments.question).toBe("Color?\nSize?");
    expect(normalizeClaudeToolCall({ name: "WebFetch", arguments: { url: "https://x" } }).name).toBe("web_fetch");
  });

  it("shows Yishan's MCP tools as the Yishan agent's tools", () => {
    expect(normalizeClaudeToolCall({ name: "mcp__yishan__memory_search", arguments: {} }).name).toBe("memory_search");
  });

  it("leaves other calls alone", () => {
    const call = { name: "mcp__github__get_pr", arguments: {} };
    expect(normalizeClaudeToolCall(call)).toBe(call);
  });
});
