import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";

import { useTerminal } from "@/terminal/useTerminal";
import { useThemeTokens } from "@/theme/useThemeTokens";
import TerminalInputBar from "@/views/terminal/TerminalInputBar";
import TerminalScreenView from "@/views/terminal/TerminalScreenView";

/** A terminal or Claude Code tab: live output, sized to the phone, and input. */
export default function TerminalTabView({ sessionId }: { sessionId: string }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const terminal = useTerminal(sessionId);
  const notice =
    terminal.error ??
    (terminal.status === "exited"
      ? t("terminal.ended")
      : terminal.status === "connecting"
        ? t("terminal.connecting")
        : null);

  return (
    <KeyboardAvoidingView
      style={styles.tab}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={100}
    >
      <TerminalScreenView lines={terminal.lines} onSize={terminal.resize} />
      {notice ? (
        <View style={[styles.notice, { backgroundColor: tokens.colors.backgroundApp }]}>
          <Text
            style={[styles.noticeText, { color: terminal.error ? tokens.colors.tag.red : tokens.colors.textSecondary }]}
          >
            {notice}
          </Text>
        </View>
      ) : null}
      <TerminalInputBar isEnabled={terminal.status === "running"} onSend={terminal.send} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  tab: { flex: 1 },
  notice: { paddingHorizontal: 12, paddingVertical: 6 },
  noticeText: { fontSize: 13 },
});
