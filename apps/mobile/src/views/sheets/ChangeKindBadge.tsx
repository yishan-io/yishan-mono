import type { GitChangeKind } from "@yishan-io/core/git";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";

const LETTERS: Record<GitChangeKind, string> = {
  added: "A",
  untracked: "U",
  modified: "M",
  deleted: "D",
  renamed: "R",
};

/** A changed file's kind as one letter: green when added, red when deleted, blue otherwise. */
export default function ChangeKindBadge({ kind }: { kind: GitChangeKind }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { diff, tag } = tokens.colors;
  const colors =
    kind === "added" || kind === "untracked"
      ? { color: diff.addedText, backgroundColor: diff.addedBackground }
      : kind === "deleted"
        ? { color: diff.deletedText, backgroundColor: diff.deletedBackground }
        : { color: tag.blue, backgroundColor: tokens.colors.actionSelected };
  return (
    <Text style={[styles.badge, colors]} accessibilityLabel={t(`changes.kind.${kind}`)}>
      {LETTERS[kind]}
    </Text>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: 20,
    height: 20,
    borderRadius: 4,
    overflow: "hidden",
    textAlign: "center",
    lineHeight: 20,
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: "700",
  },
});
