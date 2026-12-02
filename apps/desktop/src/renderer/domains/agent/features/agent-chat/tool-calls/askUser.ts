import type { AskUserAnswer } from "@renderer/ui/agent/tool-cards/AskUserToolCard";
import type { ResultDisplay } from "../../../chat/transcript/presentation.types";

/** Reads the question and the answer so far of an ask_user call. */
export function parseAskUserCall(args: Readonly<Record<string, unknown>>, result: ResultDisplay | null) {
  const question = [result?.details?.question, args.question].find(
    (value): value is string => typeof value === "string",
  );

  return { question: question ?? "ask_user", answer: parseAnswer(result?.details) };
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
