import { errorText } from "@/i18n/errorText";
import type { UIAnswer, UIRequest } from "@yishan-io/core/daemon/generated";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { answerRequest } from "@/agentChat/chatActions";
import { cancelAnswer, confirmAnswer, requestForm, selectionAnswer, textAnswer } from "@/agentChat/uiRequest";
import { useThemeTokens } from "@/theme/useThemeTokens";
import RequestChoices from "@/views/chat/RequestChoices";

type Props = { sessionId: string; request: UIRequest };

/** The agent's question or approval at the bottom of the conversation, answered like on the desktop. */
export default function PendingRequestPanel({ sessionId, request }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const form = requestForm(request);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [state, setState] = useState<{ isSending: boolean; error: string }>({ isSending: false, error: "" });
  const { question } = request;

  const answer = (value: UIAnswer) => {
    setState({ isSending: true, error: "" });
    // On success the request's end event removes this panel.
    answerRequest(sessionId, request.requestId, value).catch((reason: unknown) =>
      setState({ isSending: false, error: errorText(reason, t) }),
    );
  };
  const disabled = state.isSending;
  const accent = tokens.colors.tag.amber;
  const typed = text.trim();

  return (
    <View style={[styles.panel, { borderTopColor: accent, backgroundColor: tokens.colors.backgroundApp }]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.label, { color: accent }]}>
          {form.kind === "confirm" ? t("agentChat.askUser.confirmTitle") : t("agentChat.askUser.questionTitle")}
          {request.origin?.role ? ` · ${request.origin.role}` : ""}
        </Text>
        <Text style={[styles.question, { color: tokens.colors.textPrimary }]}>{question.text}</Text>
        {question.context ? (
          <Text style={[styles.context, { color: tokens.colors.textSecondary }]}>{question.context}</Text>
        ) : null}
        {form.kind === "choice" ? (
          <RequestChoices
            options={form.options}
            isMultiple={form.isMultiple}
            picked={picked}
            disabled={disabled}
            onPick={(title) =>
              form.isMultiple
                ? setPicked(picked.includes(title) ? picked.filter((p) => p !== title) : [...picked, title])
                : answer(selectionAnswer([title]))
            }
          />
        ) : null}
        {form.kind === "text" || (form.kind === "choice" && form.allowsText) ? (
          <TextInput
            value={text}
            onChangeText={setText}
            editable={!disabled}
            multiline
            placeholder={
              form.kind === "text" && form.placeholder ? form.placeholder : t("agentChat.askUser.customResponse")
            }
            placeholderTextColor={tokens.colors.textSecondary}
            style={[
              styles.input,
              {
                color: tokens.colors.textPrimary,
                borderColor: tokens.colors.borderDefault,
                backgroundColor: tokens.colors.backgroundSurface,
              },
            ]}
          />
        ) : null}
        {state.error ? <Text style={[styles.context, { color: tokens.colors.tag.red }]}>{state.error}</Text> : null}
      </ScrollView>
      <View style={styles.actions}>
        <ActionButton label={t("common.actions.cancel")} onPress={() => answer(cancelAnswer)} disabled={disabled} />
        {form.kind === "confirm" ? (
          <>
            <ActionButton
              label={t("agentChat.askUser.prompt.decline")}
              onPress={() => answer(confirmAnswer(false))}
              disabled={disabled}
              tone="danger"
            />
            <ActionButton
              label={t("agentChat.askUser.prompt.allow")}
              onPress={() => answer(confirmAnswer(true))}
              disabled={disabled}
              tone="primary"
            />
          </>
        ) : typed ? (
          <ActionButton
            label={t("agentChat.composer.send")}
            onPress={() => answer(textAnswer(typed))}
            disabled={disabled}
            tone="primary"
          />
        ) : form.kind === "choice" && form.isMultiple ? (
          <ActionButton
            label={
              picked.length ? t("common.actions.confirmCount", { count: picked.length }) : t("common.actions.confirm")
            }
            onPress={() => answer(selectionAnswer(form.options.map((o) => o.title).filter((t) => picked.includes(t))))}
            disabled={disabled || picked.length === 0}
            tone="primary"
          />
        ) : null}
      </View>
    </View>
  );
}

type ActionProps = { label: string; onPress: () => void; disabled: boolean; tone?: "primary" | "danger" };

function ActionButton({ label, onPress, disabled, tone }: ActionProps) {
  const tokens = useThemeTokens();
  const isPrimary = tone === "primary";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.action,
        isPrimary
          ? { backgroundColor: disabled ? tokens.colors.borderDefault : tokens.colors.primary }
          : {
              borderWidth: 1,
              borderColor: tokens.colors.borderDefault,
              backgroundColor: tokens.colors.backgroundSurface,
            },
      ]}
      accessibilityRole="button"
    >
      <Text
        style={[
          styles.actionText,
          {
            color: isPrimary
              ? tokens.colors.backgroundSurface
              : tone === "danger"
                ? tokens.colors.tag.red
                : tokens.colors.textPrimary,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { borderTopWidth: 1, paddingBottom: 10 },
  scroll: { maxHeight: 360 },
  content: { paddingHorizontal: 16, paddingTop: 14, gap: 10 },
  label: { fontSize: 13, fontWeight: "600" },
  question: { fontSize: 16, lineHeight: 23, fontWeight: "600" },
  context: { fontSize: 14, lineHeight: 20 },
  input: {
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
  },
  actions: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  action: { flex: 1, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  actionText: { fontSize: 16, fontWeight: "600" },
});
