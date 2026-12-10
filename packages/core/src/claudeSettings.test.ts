import { describe, expect, it } from "vitest";
import { parseClaudeSettings } from "./claudeSettings";

describe("parseClaudeSettings", () => {
  it("opens a chat unless the terminal was chosen", () => {
    expect(parseClaudeSettings(undefined)).toEqual({ openIn: "chat" });
    expect(parseClaudeSettings("terminal")).toEqual({ openIn: "chat" });
    expect(parseClaudeSettings({ openIn: "other" })).toEqual({ openIn: "chat" });
    expect(parseClaudeSettings({ openIn: "chat" })).toEqual({ openIn: "chat" });
    expect(parseClaudeSettings({ openIn: "terminal" })).toEqual({ openIn: "terminal" });
  });
});
