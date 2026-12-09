import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";

/** `+N −M`, leaving out a zero side; nothing without changes. */
export default function ChangeTotalsText({ additions, deletions }: { additions: number; deletions: number }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  if (additions === 0 && deletions === 0) return null;
  return (
    <Text style={styles.totals} accessibilityLabel={t("changes.totalsLabel", { additions, deletions })}>
      {additions > 0 ? <Text style={{ color: tokens.colors.tag.green }}>+{additions}</Text> : null}
      {additions > 0 && deletions > 0 ? " " : null}
      {deletions > 0 ? <Text style={{ color: tokens.colors.tag.red }}>−{deletions}</Text> : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  totals: { fontFamily: MONO_FONT, fontSize: 12 },
});
