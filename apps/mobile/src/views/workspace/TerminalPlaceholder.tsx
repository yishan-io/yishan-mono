import { StyleSheet, Text, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import { KIND_LABELS, STATUS_LABELS, statusColor } from "@/views/workspace/sessionStatus";
import type { WorkspaceSession } from "@/workspaces/workspaceSessions";

/** A terminal or Claude Code tab until the phone can show terminals. */
export default function TerminalPlaceholder({ session }: { session: WorkspaceSession }) {
  const tokens = useThemeTokens();
  return (
    <View style={styles.center}>
      <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>{session.title}</Text>
      <Text style={[styles.status, { color: statusColor(session.status, tokens) }]}>
        {KIND_LABELS[session.kind]} · {STATUS_LABELS[session.status]}
      </Text>
      <Text style={[styles.message, { color: tokens.colors.textSecondary }]}>
        Terminals open on the phone in a later version. Until then, answer it on the computer.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  title: { fontSize: 18, fontWeight: "600" },
  status: { fontSize: 14, fontWeight: "600" },
  message: { fontSize: 14, textAlign: "center" },
});
