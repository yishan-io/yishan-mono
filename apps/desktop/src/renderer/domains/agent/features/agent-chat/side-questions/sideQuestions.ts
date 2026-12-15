import type { SideQuestion, SideQuestionExchange, SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { agentChatStore } from "../../../state/agentChatStore";

/** Whether the chat's agent answers side questions; false until the chat has told what it supports. */
export function useCanAskSideQuestions(sessionId: string): boolean {
  return agentChatStore((state) => {
    const chat = state.sessionsByTabId[sessionId];
    return Boolean(chat?.hasLoadedState) && !chat?.unsupportedMethods.includes("sideQuestion.ask");
  });
}

/** The newest exchange, which says where the item stands. */
export function lastExchange(item: SideQuestion): SideQuestionExchange | undefined {
  return item.exchanges.at(-1);
}

export function isWaiting(item: SideQuestion): boolean {
  return lastExchange(item)?.state === "running";
}

/** Whether an answer, or a failure, arrived after `since`. */
export function hasNewsSince(items: readonly SideQuestion[], since: number | undefined): boolean {
  if (since === undefined) return false;
  return items.some(({ exchanges }) =>
    exchanges.some(({ state, finishedAt }) => (state === "done" || state === "failed") && finishedAt > since),
  );
}

/** An answer as text for the main composer, after what it is about. */
export function toComposerText(item: SideQuestion, exchange: SideQuestionExchange): string {
  const about = (item.quote?.text ?? exchange.question).trim();
  const quoted = about
    .split("\n")
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");
  return `${quoted}\n\n${exchange.answer.trim()}`;
}

/** Where the lines of a quote from a diff are, as "path:12-14"; null for a quote of the chat. */
export function quotedLines({ file }: SideQuestionQuote): string | null {
  if (!file) return null;
  const lines = file.startLine === file.endLine ? `${file.startLine}` : `${file.startLine}-${file.endLine}`;
  return `${file.path}:${lines}`;
}
