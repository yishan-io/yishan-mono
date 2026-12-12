import type { GitCommit } from "@yishan-io/core/daemon/generated";
import { Pressable, StyleSheet, Text } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import CommitMetaText from "@/views/sheets/CommitMetaText";

/** One commit in a list: its subject, short hash, author and time. */
export default function CommitRow({ commit, onPress }: { commit: GitCommit; onPress: () => void }) {
  const tokens = useThemeTokens();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, { backgroundColor: tokens.colors.backgroundSurface, borderColor: tokens.colors.secondary }]}
      accessibilityRole="button"
    >
      <Text style={[styles.subject, { color: tokens.colors.textPrimary }]} numberOfLines={2}>
        {commit.subject}
      </Text>
      <CommitMetaText commit={commit} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  subject: { fontSize: 15, fontWeight: "500" },
});
