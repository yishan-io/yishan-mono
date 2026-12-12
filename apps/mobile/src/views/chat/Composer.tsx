import { errorText } from "@/i18n/errorText";
import type { AgentSessionModelInfo } from "@yishan-io/core/daemon/generated";
import { ArrowUp, Square } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { sendMessage, stopTurn } from "@/agentChat/chatActions";
import { type ComposerCommands, applySuggestion, findSuggestions, toPrompt } from "@/agentChat/composerSuggestions";

import { useThemeTokens } from "@/theme/useThemeTokens";
import ModelChip from "@/views/chat/ModelChip";
import SuggestionList from "@/views/chat/SuggestionList";
import Icon from "@/views/icon/Icon";

type Props = {
  sessionId: string;
  isWorking: boolean;
  isEnabled: boolean;
  model: AgentSessionModelInfo | null;
  thinkingLevel: string;
  /** False for a chat whose agent keeps its model itself (Claude Code on an older computer). */
  canChangeModel: boolean;
  /** A Claude Code chat's own models; null to list the computer's. */
  sessionModels: AgentSessionModelInfo[] | null;
  isClaude: boolean;
  /** What the field suggests while a `/` or `@` word is typed. */
  commands: ComposerCommands;
};

/** The message field. While the agent works a message steers it, and the button stops it when the field is empty. */
export default function Composer({
  sessionId,
  isWorking,
  isEnabled,
  model,
  thinkingLevel,
  canChangeModel,
  sessionModels,
  isClaude,
  commands,
}: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState("");
  const message = text.trim();
  const suggestions = isEnabled ? findSuggestions(text, caret, commands) : null;
  const showsStop = isWorking && message === "";

  const run = (action: () => Promise<void>, onDone?: () => void) => {
    setSending(true);
    setError("");
    action().then(
      () => {
        setSending(false);
        onDone?.();
      },
      (reason: unknown) => {
        setSending(false);
        setError(errorText(reason, t));
      },
    );
  };
  const onPress = () => {
    if (showsStop) run(() => stopTurn(sessionId));
    else if (message)
      run(
        () => sendMessage(sessionId, toPrompt(message, isClaude, commands), isWorking),
        () => setText(""),
      );
  };

  const canPress = isEnabled && !isSending && (showsStop || message !== "");
  return (
    <View
      style={[
        styles.bar,
        { borderTopColor: tokens.colors.secondary, backgroundColor: tokens.colors.backgroundSurface },
      ]}
    >
      {error ? <Text style={[styles.error, { color: tokens.colors.tag.red }]}>{error}</Text> : null}
      {suggestions ? (
        <SuggestionList
          items={suggestions.items}
          onPick={(item) => {
            const next = applySuggestion(text, suggestions.token, item);
            setText(next.text);
            setCaret(next.caret);
          }}
        />
      ) : null}
      {canChangeModel ? (
        <ModelChip
          sessionId={sessionId}
          model={model}
          thinkingLevel={thinkingLevel}
          isEnabled={isEnabled}
          sessionModels={sessionModels}
        />
      ) : null}
      <View style={styles.row}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSelectionChange={({ nativeEvent }) => setCaret(nativeEvent.selection.end)}
          editable={isEnabled}
          multiline
          placeholder={isWorking ? t("agentChat.composer.placeholderWorking") : t("agentChat.composer.placeholder")}
          placeholderTextColor={tokens.colors.textSecondary}
          style={[
            styles.input,
            {
              color: tokens.colors.textPrimary,
              borderColor: tokens.colors.borderDefault,
              backgroundColor: tokens.colors.backgroundApp,
            },
          ]}
        />
        <Pressable
          onPress={onPress}
          disabled={!canPress}
          style={[
            styles.button,
            { backgroundColor: canPress ? tokens.colors.textPrimary : tokens.colors.borderDefault },
          ]}
          accessibilityRole="button"
          accessibilityLabel={showsStop ? t("agentChat.composer.stop") : t("agentChat.composer.send")}
        >
          {isSending ? (
            <ActivityIndicator color={tokens.colors.backgroundSurface} />
          ) : showsStop ? (
            <Icon icon={Square} size="sm" color={tokens.colors.backgroundSurface} fillOpacity={1} />
          ) : (
            <Icon icon={ArrowUp} color={tokens.colors.backgroundSurface} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, gap: 6 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    fontSize: 15,
  },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  error: { fontSize: 13 },
});
