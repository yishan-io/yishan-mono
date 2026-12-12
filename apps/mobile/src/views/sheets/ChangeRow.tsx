import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { type ChangeEntry, splitPath } from "@/changes/changeList";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ChangeKindBadge from "@/views/sheets/ChangeKindBadge";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";

/** One changed file in a list: how it changed, its name and folder, and its line counts when known. */
export default function ChangeRow({ file, onPress }: { file: ChangeEntry; onPress: () => void }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { name, folder } = splitPath(file.path);
  const isDeleted = file.kind === "deleted";
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, { backgroundColor: tokens.colors.backgroundSurface, borderColor: tokens.colors.secondary }]}
      accessibilityRole="button"
      accessibilityLabel={t("changes.fileLabel", { path: file.path, kind: t(`changes.kind.${file.kind}`) })}
    >
      <ChangeKindBadge kind={file.kind} />
      <View style={styles.rowText}>
        <Text
          style={[
            styles.name,
            { color: isDeleted ? tokens.colors.textSecondary : tokens.colors.textPrimary },
            isDeleted ? styles.deleted : null,
          ]}
          numberOfLines={1}
        >
          {name}
        </Text>
        {folder ? (
          <Text style={[styles.folder, { color: tokens.colors.textSecondary }]} numberOfLines={1} ellipsizeMode="head">
            {folder}
          </Text>
        ) : null}
      </View>
      <ChangeTotalsText additions={file.additions ?? 0} deletions={file.deletions ?? 0} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 15, fontWeight: "500" },
  deleted: { textDecorationLine: "line-through" },
  folder: { fontFamily: MONO_FONT, fontSize: 11 },
});
