import { Box } from "@mui/material";
import type { SideQuestionQuote } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { sideQuestionPanelStore } from "../../../state/sideQuestionPanelStore";
import { QuestionField } from "./QuestionField";
import { QuoteBlock } from "./QuoteBlock";
import { useAskSideQuestion } from "./useAskSideQuestion";

type Props = {
  sessionId: string;
  quote: SideQuestionQuote | null;
};

/** A side question being written; with a quote it may stay empty, which asks to explain the quote. */
export function NewQuestion({ sessionId, quote }: Props) {
  const { t } = useTranslation();
  const ask = useAskSideQuestion(sessionId);

  const handleAsk = async (question: string) => {
    const isAsked = await ask({ question, ...(quote ? { quote } : {}) });
    if (isAsked) sideQuestionPanelStore.getState().discardQuestion(sessionId);
    return isAsked;
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1, py: 1.5, borderBottom: 1, borderColor: "divider" }}>
      {quote ? <QuoteBlock text={quote.text} /> : null}
      <QuestionField
        autoFocus
        allowEmpty={quote !== null}
        placeholder={t(quote ? "agentChat.sideQuestions.askAboutQuote" : "agentChat.sideQuestions.askAnything")}
        onAsk={handleAsk}
      />
    </Box>
  );
}
