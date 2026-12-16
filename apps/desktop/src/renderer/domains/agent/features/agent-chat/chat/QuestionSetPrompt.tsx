import { Button, Stack, Typography } from "@mui/material";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { draftAnswer, EMPTY_QUESTION_DRAFT, setAnswers } from "@yishan-io/core/agentChat";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { agentChatStore } from "../../../state/agentChatStore";
import { AnswerField } from "./AnswerField";
import { QuestionFrame } from "./QuestionFrame";
import { QuestionTabs } from "./QuestionTabs";

type Props = {
  sessionId: string;
  onCancel: () => Promise<void> | void;
};

/**
 * Asks the pending set of questions: the user moves between them in any order, and one submit sends every
 * answer. The answers so far are in the chat store, so they are still there after a look at another tab.
 */
export function QuestionSetPrompt({ sessionId, onCancel }: Props) {
  const { t } = useTranslation();
  const request = agentChatStore((state) => state.sessionsByTabId[sessionId]?.pendingUiRequest);
  const setDraft = agentChatStore((state) => state.sessionsByTabId[sessionId]?.questionSetDraft);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const questions = request?.questions;
  const question = setDraft && questions?.[setDraft.current];
  if (!request || !questions || !setDraft || !question) return null;
  const { current, answers: drafts } = setDraft;
  const draft = drafts[current] ?? EMPTY_QUESTION_DRAFT;
  const answers = setAnswers(questions, drafts);
  const { showQuestion, setQuestionDraft } = agentChatStore.getState();

  const submit = async () => {
    if (!answers) return;
    setIsSubmitting(true);
    agentChatStore.getState().clearTurnError(sessionId);
    try {
      await getAgentChatBackend(sessionId).submitQuestionSet(sessionId, request.id, answers);
    } catch (error) {
      agentChatStore.getState().setTurnError(sessionId, getErrorMessage(error));
      setIsSubmitting(false);
    }
  };

  return (
    <QuestionFrame originRole={request.originRole}>
      <QuestionTabs
        questions={questions}
        current={current}
        isAnswered={(index) => {
          const other = questions[index];
          return Boolean(other && draftAnswer(other, drafts[index] ?? EMPTY_QUESTION_DRAFT));
        }}
        onShow={(index) => showQuestion(sessionId, index)}
      />
      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
        {question.text}
      </Typography>
      <AnswerField
        key={current}
        question={question}
        draft={draft}
        onChange={(next) => setQuestionDraft(sessionId, next)}
      />
      <Stack direction="row" spacing={1}>
        <Button
          color="primary"
          size="small"
          variant="contained"
          disabled={!answers}
          loading={isSubmitting}
          onClick={() => void submit()}
        >
          {t("common.actions.submit")}
        </Button>
        {current < questions.length - 1 ? (
          <Button size="small" variant="outlined" onClick={() => showQuestion(sessionId, current + 1)}>
            {t("agentChat.askUser.prompt.next")}
          </Button>
        ) : null}
        {question.kind === "choice" && draft.usesText ? (
          <Button
            size="small"
            variant="text"
            onClick={() => setQuestionDraft(sessionId, { ...draft, usesText: false })}
          >
            {t("agentChat.askUser.prompt.backToOptions")}
          </Button>
        ) : null}
        <Button size="small" variant="text" disabled={isSubmitting} onClick={() => void onCancel()}>
          {t("common.actions.cancel")}
        </Button>
      </Stack>
    </QuestionFrame>
  );
}
