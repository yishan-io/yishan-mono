import type { GitCommit } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";

import { formatDateTime } from "@/i18n/formatDateTime";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";

/** A commit's short hash, author and time on one line. */
export default function CommitMetaText({ commit }: { commit: GitCommit }) {
  const tokens = useThemeTokens();
  const { i18n } = useTranslation();
  return (
    <Text style={[styles.meta, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
      <Text style={styles.hash}>{commit.shortHash}</Text>
      {` · ${commit.authorName} · ${formatDateTime(commit.committedAt, i18n.language)}`}
    </Text>
  );
}

const styles = StyleSheet.create({
  meta: { flexShrink: 1, fontSize: 12 },
  hash: { fontFamily: MONO_FONT },
});
