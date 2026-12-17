import type { AgentModel } from "../../chat/types";

/** The provider Claude Code's models are listed under, as the daemon reports them. */
const CLAUDE_PROVIDER = "anthropic";

/**
 * Claude Code's model aliases, for a chat not started yet: Claude only lists its models once it runs, and these
 * names always resolve to its current model of each family. The chat's own menu shows Claude's full list.
 */
export const CLAUDE_DEFAULT_MODEL: AgentModel = { id: "default", name: "Default", provider: CLAUDE_PROVIDER };

export const CLAUDE_START_MODELS: AgentModel[] = [
  CLAUDE_DEFAULT_MODEL,
  { id: "opus", name: "Opus", provider: CLAUDE_PROVIDER },
  { id: "fable", name: "Fable", provider: CLAUDE_PROVIDER },
  { id: "sonnet", name: "Sonnet", provider: CLAUDE_PROVIDER },
  { id: "haiku", name: "Haiku", provider: CLAUDE_PROVIDER },
];
