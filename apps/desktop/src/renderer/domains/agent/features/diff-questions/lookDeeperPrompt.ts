import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";

/** Asked when the user gave no question of their own. */
const DEFAULT_QUESTION = "How does this code work, and what does it affect?";

/**
 * The first prompt of a chat that reads the code to answer a question about
 * lines of a diff: where they are, the diff text, and the question. The chat
 * cannot change files; the prompt says so, so it does not try.
 */
export function lookDeeperPrompt(quote: SideQuestionQuote, question: string): string {
  const where = quote.file
    ? `${lineRange(quote.file.startLine, quote.file.endLine)} of ${quote.file.path}, as ${isOne(quote) ? "it is" : "they are"} ` +
      `${quote.file.side === "old" ? "before" : "after"} the change`
    : "these lines";
  return [
    `Read the code of this workspace to answer my question about ${where}, in this diff:`,
    "",
    "<diff>",
    quote.text,
    "</diff>",
    "",
    question.trim() || DEFAULT_QUESTION,
    "",
    "This chat can only read and search: it cannot change files or run commands. Answer in the language of " +
      "my question, in short, plain sentences, with the paths and symbols you base the answer on.",
  ].join("\n");
}

function lineRange(start: number, end: number): string {
  return start === end ? `line ${start}` : `lines ${start}-${end}`;
}

function isOne({ file }: SideQuestionQuote): boolean {
  return file?.startLine === file?.endLine;
}
