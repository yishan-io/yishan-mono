import { StyleSheet, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import { statusColor } from "@/views/workspace/sessionStatus";
import type { SessionStatus } from "@/workspaces/workspaceSessions";

/** A session's or workspace's status: filled while it works or waits, an outline when idle. */
export default function SessionDot({ status }: { status: SessionStatus }) {
  const tokens = useThemeTokens();
  const color = statusColor(status, tokens);
  const isActive = status === "waiting" || status === "working";
  return (
    <View
      style={[styles.dot, { borderColor: color, backgroundColor: isActive ? color : "transparent" }]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

const styles = StyleSheet.create({
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
});
