import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

/** A titled card of settings rows. */
export default function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  const tokens = useThemeTokens();
  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: tokens.colors.textSecondary }]}>{title}</Text>
      <View
        style={[
          styles.card,
          { backgroundColor: tokens.colors.backgroundSurface, borderColor: tokens.colors.borderDefault },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

type RowProps = { label: string; value?: string; children?: ReactNode };

/** One settings row: a label, an optional value, and a control below or beside it. */
export function SettingsRow({ label, value, children }: RowProps) {
  const tokens = useThemeTokens();
  return (
    <View style={[styles.row, { borderTopColor: tokens.colors.secondary }]}>
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: tokens.colors.textPrimary }]}>{label}</Text>
        {value ? (
          <Text style={[styles.value, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
            {value}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  title: { fontSize: 12, fontWeight: "600", paddingHorizontal: 4 },
  card: { borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  row: { gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, marginTop: -1 },
  rowText: { gap: 2 },
  label: { fontSize: 15 },
  value: { fontSize: 13 },
});
