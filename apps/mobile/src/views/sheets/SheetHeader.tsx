import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";

/** A sheet's top row: what it shows, and an X to close it. */
export default function SheetHeader({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  return (
    <View style={[styles.row, { borderBottomColor: tokens.colors.secondary }]}>
      <View style={styles.content}>{children}</View>
      <Pressable
        onPress={onClose}
        style={styles.close}
        accessibilityRole="button"
        accessibilityLabel={t("common.actions.close")}
      >
        <Icon icon={X} color={tokens.colors.textSecondary} />
      </Pressable>
    </View>
  );
}

type SegmentsProps<T extends string> = {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

/** Two or more tabs as one segmented control. */
export function Segments<T extends string>({ options, value, onChange }: SegmentsProps<T>) {
  const tokens = useThemeTokens();
  return (
    <View style={[styles.segments, { backgroundColor: tokens.colors.secondary }]} accessibilityRole="tablist">
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[styles.segment, isSelected ? { backgroundColor: tokens.colors.backgroundSurface } : null]}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
          >
            <Text
              style={[
                styles.segmentText,
                { color: isSelected ? tokens.colors.textPrimary : tokens.colors.textSecondary },
                isSelected ? styles.selectedText : null,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  content: { flex: 1, minWidth: 0 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  segments: { flexDirection: "row", borderRadius: 10, padding: 3 },
  segment: { flex: 1, height: 34, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  segmentText: { fontSize: 14 },
  selectedText: { fontWeight: "600" },
});
