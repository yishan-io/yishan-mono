import { LEADING_COMMAND_REGEX, type SlashCommand } from "@yishan-io/core/agentChat";
import { useCallback } from "react";
import { sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { useCanAskSideQuestions } from "./sideQuestions";
import { useAskSideQuestion } from "./useAskSideQuestion";

const COMMAND_NAME = "btw";

/** Puts `/btw` first in a chat's commands, in place of one the agent lists itself. */
export function withSideQuestionCommand(commands: SlashCommand[], description: string): SlashCommand[] {
  const title = `/${COMMAND_NAME}`;
  return [
    { id: `command:${COMMAND_NAME}`, category: "command", title, description },
    ...commands.filter((command) => command.title !== title),
  ];
}

/** The question of a `/btw <question>` prompt, "" without one; null when the prompt is something else. */
export function parseSideQuestion(prompt: string): string | null {
  const [, name, rest = ""] = LEADING_COMMAND_REGEX.exec(prompt.trim()) ?? [];
  return name === COMMAND_NAME ? rest.trim() : null;
}

/**
 * Asks `/btw <question>` in the panel instead of sending it; a bare `/btw` opens the panel. The returned
 * function resolves null for any other prompt, else whether the composer may clear.
 */
export function useSideQuestionCommand(sessionId: string): (prompt: string) => Promise<boolean | null> {
  const canAsk = useCanAskSideQuestions(sessionId);
  const ask = useAskSideQuestion(sessionId);
  return useCallback(
    async (prompt) => {
      const question = canAsk ? parseSideQuestion(prompt) : null;
      if (question === null) return null;
      if (question) return ask({ question });
      sideQuestionPanelStore.getState().startQuestion(sessionId);
      return true;
    },
    [ask, canAsk, sessionId],
  );
}
