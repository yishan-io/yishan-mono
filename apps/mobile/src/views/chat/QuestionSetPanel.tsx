import {
  EMPTY_QUESTION_DRAFT,
  type RequestAnswers,
  draftAnswer,
  pickOption,
  requestQuestions,
  setAnswers,
} from "@yishan-io/core/agentChat";
import type { UIRequest } from "@yishan-io/core/daemon/generated";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { answerRequest } from "@/agentChat/chatActions";
import { cancelAnswer } from "@/agentChat/uiRequest";
import { errorText } from "@/i18n/errorText";
import { EMPTY_SET_DRAFT, useQuestionSetStore } from "@/state/questionSetStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import RequestAction from "@/views/chat/RequestAction";
import RequestChoices from "@/views/chat/RequestChoices";
import RequestTextInput from "@/views/chat/RequestTextInput";
import Icon from "@/views/icon/Icon";

type Props = { sessionId: string; request: UIRequest };

/** Questions the agent asks together: the user steps through them and submits every answer at once. */
export default function QuestionSetPanel({ sessionId, request }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { requestId } = request;
  const { current, answers: drafts } = useQuestionSetStore((state) => state.drafts[requestId]) ?? EMPTY_SET_DRAFT;
  const { showQuestion, setAnswer, forget } = useQuestionSetStore.getState();
  const [state, setState] = useState<{ isSending: boolean; error: string }>({ isSending: false, error: "" });

  const questions = requestQuestions(request);
  const question = questions[current] ?? request.question;
  const draft = drafts[current] ?? EMPTY_QUESTION_DRAFT;
  const answers = setAnswers(questions, drafts);
  const isConfirm = question.kind === "confirm";
  const yesNo = [t("common.actions.confirm"), t("agentChat.askUser.prompt.decline")];
  const accent = tokens.colors.tag.amber;
  const disabled = state.isSending;

  const send = (value: RequestAnswers) => {
    setState({ isSending: true, error: "" });
    // On success the request's end event removes this panel.
    answerRequest(sessionId, requestId, value).then(
      () => forget(requestId),
      (reason: unknown) => setState({ isSending: false, error: errorText(reason, t) }),
    );
  };

  return (
    <View style={[styles.panel, { borderTopColor: accent, backgroundColor: tokens.colors.backgroundApp }]}>
      <View style={styles.header}>
        <StepButton
          icon={ChevronLeft}
          label={t("agentChat.askUser.previousQuestion")}
          disabled={current === 0}
          onPress={() => showQuestion(requestId, current - 1)}
        />
        <View style={styles.position}>
          <Text style={[styles.label, { color: accent }]} numberOfLines={1}>
            {[question.context || t("agentChat.askUser.questionTitle"), request.origin?.role]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <Text style={[styles.note, { color: tokens.colors.textSecondary }]}>
            {[
              t("agentChat.askUser.position", { current: current + 1, total: questions.length }),
              draftAnswer(question, draft) ? t("agentChat.askUser.answered") : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        <StepButton
          icon={ChevronRight}
          label={t("agentChat.askUser.nextQuestion")}
          disabled={current === questions.length - 1}
          onPress={() => showQuestion(requestId, current + 1)}
        />
      </View>
      <ScrollView
        key={current}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.question, { color: tokens.colors.textPrimary }]}>{question.text}</Text>
        {isConfirm ? (
          <RequestChoices
            options={yesNo.map((title) => ({ title }))}
            isMultiple={false}
            picked={draft.confirmed === undefined ? [] : yesNo.slice(draft.confirmed ? 0 : 1, draft.confirmed ? 1 : 2)}
            disabled={disabled}
            onPick={(title) => setAnswer(requestId, { ...draft, confirmed: title === yesNo[0] })}
          />
        ) : question.kind === "choice" ? (
          <RequestChoices
            options={question.options ?? []}
            isMultiple={question.allowMultiple ?? false}
            picked={draft.usesText ? [] : draft.picked}
            disabled={disabled}
            onPick={(title) =>
              // Own text hides the ticks, so a tap then starts from none.
              setAnswer(requestId, pickOption(question, draft.usesText ? { ...draft, picked: [] } : draft, title))
            }
          />
        ) : null}
        {question.kind === "text" || (question.kind === "choice" && question.allowFreeform) ? (
          <RequestTextInput
            value={draft.text}
            onChange={(text) => setAnswer(requestId, { ...draft, text, usesText: text.trim() !== "" })}
            disabled={disabled}
            placeholder={question.placeholder ?? ""}
            isPicked={draft.usesText}
          />
        ) : null}
        {state.error ? <Text style={[styles.note, { color: tokens.colors.tag.red }]}>{state.error}</Text> : null}
      </ScrollView>
      <View style={styles.actions}>
        <RequestAction
          label={t("common.actions.cancel")}
          onPress={() => send({ answer: cancelAnswer })}
          disabled={disabled}
        />
        <RequestAction
          label={t("agentChat.askUser.submit")}
          onPress={() => answers && send(answers)}
          disabled={disabled || !answers}
          tone="primary"
        />
      </View>
    </View>
  );
}

type StepProps = { icon: typeof ChevronLeft; label: string; disabled: boolean; onPress: () => void };

function StepButton({ icon, label, disabled, onPress }: StepProps) {
  const tokens = useThemeTokens();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.step, { opacity: disabled ? 0.3 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon icon={icon} size="md" color={tokens.colors.textPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { borderTopWidth: 1, paddingBottom: 10 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 4, paddingTop: 6 },
  position: { flex: 1, alignItems: "center", gap: 2 },
  step: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  scroll: { maxHeight: 360 },
  content: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  label: { fontSize: 13, fontWeight: "600" },
  question: { fontSize: 16, lineHeight: 23, fontWeight: "600" },
  note: { fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 12 },
});
