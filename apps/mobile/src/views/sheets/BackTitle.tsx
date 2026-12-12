import { ArrowLeft } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";

type Props = {
  /** Where back leads, shown beside the arrow. */
  backLabel: string;
  backAccessibilityLabel: string;
  onBack: () => void;
  title: string;
  /** The line under the title. */
  children?: ReactNode;
};

/** The header of a panel opened from another one in the same sheet: back, the title, and a line about it. */
export default function BackTitle({ backLabel, backAccessibilityLabel, onBack, title, children }: Props) {
  const tokens = useThemeTokens();
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onBack}
        style={styles.back}
        accessibilityRole="button"
        accessibilityLabel={backAccessibilityLabel}
      >
        <Icon icon={ArrowLeft} size="sm" color={tokens.colors.primary} />
        <Text style={[styles.backText, { color: tokens.colors.primary }]}>{backLabel}</Text>
      </Pressable>
      <View style={styles.titles}>
        <Text style={[styles.title, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.meta}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 4 },
  back: { height: 44, flexDirection: "row", alignItems: "center", gap: 2, paddingRight: 6 },
  backText: { fontSize: 15 },
  titles: { flex: 1, minWidth: 0, gap: 1 },
  title: { fontSize: 16, fontWeight: "600" },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
});
