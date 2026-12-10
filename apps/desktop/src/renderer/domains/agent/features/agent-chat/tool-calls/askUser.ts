import type { AskUserAnswer } from "@renderer/ui/agent/tool-cards/AskUserToolCard";
import type { ResultDisplay } from "@yishan-io/core/agentChat";
import { getString } from "./toolCall";

/** Reads the question and the answer so far of an ask_user call. */
export function parseAskUserCall(args: Readonly<Record<string, unknown>>, result: ResultDisplay | null) {
  const question = getString(result?.details, "question") ?? getString(args, "question");

  return {
    question: question ?? "ask_user",
    answer: result && !result.details ? parseClaudeAnswer(result) : parseAnswer(result?.details),
  };
}

/** A Claude Code AskUserQuestion result: `... answered: "question"="answer", ...` or an error when declined. */
const CLAUDE_ANSWER_PATTERN = /"[^"]*"="([^"]*)"/g;

function parseClaudeAnswer(result: ResultDisplay): AskUserAnswer {
  if (result.isError) {
    return { kind: "cancelled" };
  }

  const answers = [...result.text.matchAll(CLAUDE_ANSWER_PATTERN)].map((match) => match[1] ?? "");
  return answers.length > 0 ? { kind: "text", text: answers.join(", ") } : { kind: "answered" };
}

function parseAnswer(details: Readonly<Record<string, unknown>> | undefined): AskUserAnswer {
  if (!details) {
    return { kind: "pending" };
  }

  if (typeof details.unavailableReason === "string" && details.unavailableReason.trim().length > 0) {
    return { kind: "unavailable", reason: details.unavailableReason };
  }

  const response = details.response as Record<string, unknown> | null | undefined;
  if (details.cancelled === true || response == null) {
    return { kind: "cancelled" };
  }

  if (response.kind === "freeform" && typeof response.text === "string") {
    return { kind: "text", text: response.text };
  }

  if (response.kind === "selection" && Array.isArray(response.selections)) {
    const selections = response.selections.filter(
      (selection): selection is string => typeof selection === "string" && selection.trim().length > 0,
    );
    if (selections.length > 0) {
      return { kind: "text", text: selections.join(", ") };
    }
  }

  return { kind: "answered" };
}
