import { Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { ToolCardShell, ToolSummaryPanel } from "../ToolCardShell";

/** What came back: the user's own words, or only what happened. */
export type AskUserAnswer =
  | { kind: "text"; text: string }
  | { kind: "unavailable"; reason: string }
  | { kind: "pending" | "cancelled" | "answered" };

type Props = {
  question: string;
  answer: AskUserAnswer;
  isError: boolean;
};

/** A question put to the user and the answer. */
export function AskUserToolCard({ question, answer, isError }: Props) {
  const { t } = useTranslation();

  return (
    <ToolCardShell isError={isError} outlined>
      <ToolSummaryPanel>
        <Typography variant="body2" sx={{ mb: 1 }}>
          <Typography component="span" variant="caption" sx={{ color: "text.secondary", mr: 0.75 }}>
            {t("agentChat.askUser.card.question")}
          </Typography>
          {question}
        </Typography>
        <Typography variant="body2">
          <Typography component="span" variant="caption" sx={{ color: "text.secondary", mr: 0.75 }}>
            {t("agentChat.askUser.card.answer")}
          </Typography>
          {answer.kind === "text"
            ? answer.text
            : answer.kind === "unavailable"
              ? t("agentChat.askUser.card.unavailable", { reason: answer.reason })
              : t(`agentChat.askUser.card.${answer.kind}`)}
        </Typography>
      </ToolSummaryPanel>
    </ToolCardShell>
  );
}
