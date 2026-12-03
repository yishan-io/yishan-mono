import { describe, expect, it } from "vitest";
import type { RichComposerSlashCommand } from "./composer/RichComposer";
import { expandSkillCommand } from "./slashCommands";

const SLASH_COMMANDS: RichComposerSlashCommand[] = [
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
