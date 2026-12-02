import { AskUserToolCard } from "@renderer/ui/agent/tool-cards/AskUserToolCard";
import { useTranslation } from "react-i18next";
import type { AgentToolCallCardProps } from "./summary";

type AskUserDetails = {
  question?: unknown;
  cancelled?: unknown;
  unavailableReason?: unknown;
  response?: Record<string, unknown> | null;
};

/** An ask_user call with its answer put into words. */
export function AskUserToolCall({ toolCall, result, isError }: AgentToolCallCardProps) {
  const { t } = useTranslation();
  const details = (result?.details ?? null) as AskUserDetails | null;
  const question = [details?.question, toolCall.arguments.question].find(
    (value): value is string => typeof value === "string",
  );

  return (
    <AskUserToolCard question={question ?? "ask_user"} answer={buildAnswerSummary(details, t)} isError={isError} />
  );
}

function buildAnswerSummary(
  details: AskUserDetails | null,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (!details) {
    return t("agentChat.askUser.card.pending");
  }

  if (typeof details.unavailableReason === "string" && details.unavailableReason.trim().length > 0) {
    return t("agentChat.askUser.card.unavailable", { reason: details.unavailableReason });
  }

  if (details.cancelled === true || details.response == null) {
    return t("agentChat.askUser.card.cancelled");
  }

  const { response } = details;

  if (response.kind === "freeform" && typeof response.text === "string") {
    return response.text;
  }

  if (response.kind === "selection" && Array.isArray(response.selections)) {
    const selections = response.selections.filter(
      (selection): selection is string => typeof selection === "string" && selection.trim().length > 0,
    );
    if (selections.length > 0) {
      return selections.join(", ");
    }
  }

  return t("agentChat.askUser.card.answered");
}
