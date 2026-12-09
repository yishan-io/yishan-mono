import { getErrorMessage } from "@yishan-io/core";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { sendMessage, stopTurn } from "@/agentChat/chatActions";
import { useThemeTokens } from "@/theme/useThemeTokens";

type Props = { sessionId: string; isWorking: boolean; isEnabled: boolean };

/** The message field. While the agent works a message steers it, and the button stops it when the field is empty. */
export default function Composer({ sessionId, isWorking, isEnabled }: Props) {
  const tokens = useThemeTokens();
  const [text, setText] = useState("");
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState("");
  const message = text.trim();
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
        setError(getErrorMessage(reason));
      },
    );
  };
  const onPress = () => {
    if (showsStop) run(() => stopTurn(sessionId));
    else if (message)
      run(
        () => sendMessage(sessionId, message, isWorking),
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
      <View style={styles.row}>
        <TextInput
          value={text}
          onChangeText={setText}
          editable={isEnabled}
          multiline
          placeholder={isWorking ? "Add to what it is doing…" : "Message ys…"}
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
          accessibilityLabel={showsStop ? "Stop" : "Send"}
        >
          {isSending ? (
            <ActivityIndicator color={tokens.colors.backgroundSurface} />
          ) : showsStop ? (
            <View style={[styles.stop, { backgroundColor: tokens.colors.backgroundSurface }]} />
          ) : (
            <Text style={[styles.arrow, { color: tokens.colors.backgroundSurface }]}>↑</Text>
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
  stop: { width: 14, height: 14, borderRadius: 3 },
  arrow: { fontSize: 20, fontWeight: "700" },
  error: { fontSize: 13 },
});
