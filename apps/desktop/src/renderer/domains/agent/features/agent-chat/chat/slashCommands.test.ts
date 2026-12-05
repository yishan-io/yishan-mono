import { describe, expect, it } from "vitest";
import type { SlashCommand } from "./composer/composerText";
import { expandSkillCommand, parseSubagentCommand } from "./slashCommands";

const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: "skill:brainstorm",
    category: "skill",
    title: "/brainstorm",
    description: "Explore ideas before implementation.",
  },
  {
    id: "agent:builder",
    category: "agent",
    title: "/builder",
    description: "Build code changes.",
  },
];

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

describe("parseSubagentCommand", () => {
  it.each([
    ["/agent explore find the config", { kind: "start", role: "explore", prompt: "find the config" }],
    ["/agent worker  fix it\nand test", { kind: "start", role: "worker", prompt: "fix it\nand test" }],
    ["/agent explore", { kind: "usage" }],
    ["/agent", { kind: "usage" }],
    ["/agents", { kind: "list" }],
    ["/agentx do it", null],
    ["run /agent explore", null],
  ])("reads %j", (prompt, command) => {
    expect(parseSubagentCommand(prompt)).toEqual(command);
  });
});
