import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { DiffRow } from "@/changes/diffRows";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";

/** One row of a unified diff: a hunk header, a gap of unchanged lines, or one line. */
function DiffRowView({ row }: { row: DiffRow }) {
  const tokens = useThemeTokens();
  const { diff } = tokens.colors;
  if (row.kind === "hunk") {
    return (
      <Text
        style={[styles.hunk, { color: tokens.colors.textSecondary, backgroundColor: tokens.colors.codeBackground }]}
      >
        {row.text}
      </Text>
    );
  }
  if (row.kind === "gap") {
    return (
      <Text style={[styles.gap, { color: tokens.colors.textSecondary, borderColor: tokens.colors.borderDefault }]}>
        {row.lines} unchanged {row.lines === 1 ? "line" : "lines"}
      </Text>
    );
  }
  const colors =
    row.kind === "added"
      ? { color: diff.addedText, backgroundColor: diff.addedBackground }
      : row.kind === "deleted"
        ? { color: diff.deletedText, backgroundColor: diff.deletedBackground }
        : { color: tokens.colors.textPrimary, backgroundColor: "transparent" };
  return (
    <View style={[styles.line, { backgroundColor: colors.backgroundColor }]}>
      <Text style={[styles.number, { color: row.kind === "context" ? tokens.colors.textSecondary : colors.color }]}>
        {row.kind === "deleted" ? "−" : row.line}
      </Text>
      <Text style={[styles.text, { color: colors.color }]}>{row.text || " "}</Text>
    </View>
  );
}

export default memo(DiffRowView);

const styles = StyleSheet.create({
  hunk: { fontFamily: MONO_FONT, fontSize: 12, paddingHorizontal: 12, paddingVertical: 6, marginVertical: 4 },
  gap: {
    fontSize: 13,
    textAlign: "center",
    paddingVertical: 10,
    marginVertical: 4,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderStyle: "dashed",
  },
  line: { flexDirection: "row" },
  number: { width: 40, paddingRight: 8, textAlign: "right", fontFamily: MONO_FONT, fontSize: 12, lineHeight: 18 },
  text: { flex: 1, paddingRight: 12, fontFamily: MONO_FONT, fontSize: 12, lineHeight: 18 },
});
