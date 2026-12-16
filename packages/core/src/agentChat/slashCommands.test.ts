import { describe, expect, it } from "vitest";
import {
  type SlashCommand,
  expandSkillCommand,
  findSuggestionToken,
  matchSlashCommands,
  toClaudeCommands,
  toSlashCommands,
  toSubagentMentions,
} from "./slashCommands";

const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: "skill:brainstorm",
    category: "skill",
    title: "/brainstorm",
    description: "Explore ideas before implementation.",
  },
  {
    id: "command:builder",
    category: "command",
    title: "/builder",
    description: "Build code changes.",
  },
];

describe("findSuggestionToken", () => {
  it("returns a range for a bare @ token", () => {
    expect(findSuggestionToken("@", 1)).toEqual({ trigger: "@", start: 0, end: 1, query: "" });
  });

  it("returns a range with the query after the @", () => {
    expect(findSuggestionToken("look at @src/foo.ts", 19)).toEqual({
      trigger: "@",
      start: 8,
      end: 19,
      query: "src/foo.ts",
    });
  });

  it("returns a range when the caret sits mid-token, extending the end to the full token", () => {
    expect(findSuggestionToken("@src/foo.ts", 7)).toEqual({ trigger: "@", start: 0, end: 11, query: "src/fo" });
  });

  it("extends the range end past the caret but not past the mention charset", () => {
    expect(findSuggestionToken("see @src/foo.ts!", 11)).toEqual({ trigger: "@", start: 4, end: 15, query: "src/fo" });
  });

  it("returns a range when the token follows a newline", () => {
    expect(findSuggestionToken("first\n@src", 10)).toEqual({ trigger: "@", start: 6, end: 10, query: "src" });
  });

  it("does not match a token that does not start with @", () => {
    expect(findSuggestionToken("hello@world", 11)).toBeNull();
  });

  it("does not match @ appearing mid-word", () => {
    expect(findSuggestionToken("user@example.com", 16)).toBeNull();
  });

  it("does not match a token containing characters outside the mention charset", () => {
    expect(findSuggestionToken("@src/foo!bar", 12)).toBeNull();
  });

  it("does not match when the caret token is a plain word after the @ token", () => {
    expect(findSuggestionToken("check @src now", 13)).toBeNull();
  });

  it("finds a slash command up to the caret", () => {
    expect(findSuggestionToken("first /Brain", 12)).toEqual({ trigger: "/", start: 6, end: 12, query: "brain" });
    expect(findSuggestionToken("and/or", 6)).toBeNull();
  });

  it("returns null for an empty value", () => {
    expect(findSuggestionToken("", 0)).toBeNull();
  });

  it("returns null when the caret offset is out of bounds", () => {
    expect(findSuggestionToken("@src", 0)).toBeNull();
    expect(findSuggestionToken("@src", 10)).toBeNull();
  });
});

describe("expandSkillCommand", () => {
  it("rewrites a leading skill slash command to pi's /skill: expansion form", () => {
    const transformedPrompt = expandSkillCommand("/brainstorm how it works", SLASH_COMMANDS);

    expect(transformedPrompt).toBe("/skill:brainstorm how it works");
  });

  it("rewrites a bare skill slash command without trailing text", () => {
    const transformedPrompt = expandSkillCommand("/brainstorm", SLASH_COMMANDS);

    expect(transformedPrompt).toBe("/skill:brainstorm");
  });

  it("does not convert non-skill slash commands", () => {
    const transformedPrompt = expandSkillCommand("/builder fix this", SLASH_COMMANDS);

    expect(transformedPrompt).toBe("/builder fix this");
  });

  it("leaves already-prefixed skill commands untouched", () => {
    const transformedPrompt = expandSkillCommand("/skill:brainstorm make it concrete", SLASH_COMMANDS);

    expect(transformedPrompt).toBe("/skill:brainstorm make it concrete");
  });

  it("leaves plain prompts untouched", () => {
    const transformedPrompt = expandSkillCommand("brainstorm this idea", SLASH_COMMANDS);

    expect(transformedPrompt).toBe("brainstorm this idea");
  });
});

describe("suggestion lists", () => {
  it("lists Claude's custom commands before its built-ins, by name", () => {
    const commands = toClaudeCommands([
      { name: "context", description: "Show context", builtin: true },
      { name: "shout", description: "Shout", argumentHint: "<text>" },
      { name: "compact", description: "Compact", builtin: true },
    ]);
    expect(commands.map(({ category, title }) => `${category} ${title}`)).toEqual([
      "skill /shout",
      "command /compact",
      "command /context",
    ]);
    expect(commands[0]?.argumentHint).toBe("<text>");
  });

  it("titles skills and subagents as they are typed", () => {
    const item = [{ name: "review", description: "Reviews" }];
    expect(toSlashCommands("skill", item)[0]).toMatchObject({ category: "skill", title: "/review" });
    expect(toSubagentMentions(item)[0]).toMatchObject({ category: "subagent", title: "@agent-review" });
  });

  it("keeps the commands whose title contains the query", () => {
    expect(matchSlashCommands(SLASH_COMMANDS, "storm").map((command) => command.title)).toEqual(["/brainstorm"]);
    expect(matchSlashCommands(SLASH_COMMANDS, "")).toHaveLength(2);
    expect(matchSlashCommands(SLASH_COMMANDS, "nothing")).toEqual([]);
  });
});
