import { toClaudeCommands, toSlashCommands, toSubagentMentions } from "@yishan-io/core/agentChat";
import { describe, expect, it } from "vitest";

import { applySuggestion, findSuggestions, toPrompt } from "@/agentChat/composerSuggestions";

const claude = {
  slashCommands: toClaudeCommands([
    { name: "compact", description: "Compact", builtin: true },
    { name: "shout", description: "Shout", argumentHint: "<text>" },
  ]),
  mentions: toSubagentMentions([{ name: "pirate", description: "Talks like a pirate" }]),
};
const ys = { slashCommands: toSlashCommands("skill", [{ name: "review", description: "Reviews" }]), mentions: [] };

const titles = (text: string, commands = claude, caret = text.length) =>
  findSuggestions(text, caret, commands)?.items.map((item) => item.title) ?? null;

describe("findSuggestions", () => {
  it("suggests commands for / and subagents for @", () => {
    expect(titles("/")).toEqual(["/shout", "/compact"]);
    expect(titles("/sho")).toEqual(["/shout"]);
    expect(titles("ask @pi")).toEqual(["@agent-pirate"]);
  });

  it("suggests nothing for plain words, unknown commands, and @ in a ys chat", () => {
    expect(titles("shout")).toBeNull();
    expect(titles("/nothing")).toBeNull();
    expect(titles("/shout ")).toBeNull();
    expect(titles("@", ys)).toBeNull();
  });

  it("follows the caret and ignores one past the text", () => {
    expect(titles("/sho later", claude, 4)).toEqual(["/shout"]);
    expect(titles("/sho later")).toBeNull();
    expect(titles("", claude, 4)).toBeNull();
  });
});

describe("applySuggestion", () => {
  const pick = (text: string, caret: number) => {
    const found = findSuggestions(text, caret, claude);
    const [item] = found?.items ?? [];
    return found && item ? applySuggestion(text, found.token, item) : null;
  };

  it("completes the word and leaves one space after it", () => {
    expect(pick("/sh", 3)).toEqual({ text: "/shout ", caret: 7 });
    expect(pick("ask @pi", 7)).toEqual({ text: "ask @agent-pirate ", caret: 18 });
    expect(pick("ask @pi now", 7)).toEqual({ text: "ask @agent-pirate now", caret: 18 });
  });
});

describe("toPrompt", () => {
  it("sends a ys skill in the form ys expands, and the rest as typed", () => {
    expect(toPrompt("/review the diff", false, ys)).toBe("/skill:review the diff");
    expect(toPrompt("/unknown x", false, ys)).toBe("/unknown x");
  });

  it("sends a Claude Code command as typed", () => {
    expect(toPrompt("/shout hello", true, claude)).toBe("/shout hello");
  });
});
