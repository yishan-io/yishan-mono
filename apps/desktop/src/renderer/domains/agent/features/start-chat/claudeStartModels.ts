import { useModels } from "@renderer/domains/model";
import { useMemo } from "react";
import type { AgentModel } from "../../chat/types";

/** The provider Claude Code's models are listed under, as the daemon reports them. */
const CLAUDE_PROVIDER = "anthropic";

/** No model picked: the chat runs Claude Code's own default. */
export const CLAUDE_DEFAULT_MODEL: AgentModel = { id: "default", name: "Default", provider: CLAUDE_PROVIDER };

/**
 * The models a Claude chat not started yet can pick: its default, then every model the installed Claude Code
 * offers, as the chat's own menu names them. The daemon falls back to Claude's aliases when it cannot ask.
 */
export function useClaudeStartModels(): AgentModel[] {
  const { models } = useModels("claude");
  return useMemo(
    () => [
      CLAUDE_DEFAULT_MODEL,
      ...models.map(({ id, name, reasoning }) => ({ id, name, reasoning, provider: CLAUDE_PROVIDER })),
    ],
    [models],
  );
}
