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
  return `${blockQuote(about)}\n\n${exchange.answer.trim()}`;
}

/**
 * A quote as text for the main composer, followed by an empty line to type on: text of the chat as a
 * Markdown block quote, lines of a diff as their place and a diff code block.
 */
export function quoteToComposerText(quote: SideQuestionQuote): string {
  const where = quotedLines(quote);
  return `${where ? `${where}\n${diffBlock(quote.text)}` : blockQuote(quote.text.trim())}\n\n`;
}

/** A fenced diff block; the fence is longer than any run of backticks in the lines. */
function diffBlock(text: string): string {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}diff\n${text.trimEnd()}\n${fence}`;
}

function blockQuote(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");
}

/** Where the lines of a quote from a diff are, as "path:12-14"; null for a quote of the chat. */
export function quotedLines({ file }: SideQuestionQuote): string | null {
  if (!file) return null;
  const lines = file.startLine === file.endLine ? `${file.startLine}` : `${file.startLine}-${file.endLine}`;
  return `${file.path}:${lines}`;
}
