import { describe, expect, it } from "vitest";
import { parseToolSearchQuery } from "./toolSearch";

describe("parseToolSearchQuery", () => {
  it.each([
    ["select:mcp__yishan__memory_search", "load", "memory_search"],
    ["select:WebSearch, mcp__claude_ai_Docs__read,", "load", "WebSearch, Docs · read"],
    ["select:", "load", ""],
    ["notebook jupyter", "search", "notebook jupyter"],
    ["+slack send", "search", "+slack send"],
    ["", "search", ""],
  ])("reads %j as %s %j", (query, mode, subject) => {
    expect(parseToolSearchQuery(query)).toEqual({ mode, subject });
  });
});
