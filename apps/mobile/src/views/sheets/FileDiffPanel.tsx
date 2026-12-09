import { errorText } from "@/i18n/errorText";
import { useQuery } from "@tanstack/react-query";
import type { DiffSource } from "@yishan-io/core/git";
import { ArrowLeft, ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { type ChangeEntry, splitPath } from "@/changes/changeList";
import { countDiffRows, toDiffRows } from "@/changes/diffRows";
import { fileDiffQueryOptions } from "@/changes/queries";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";
import DiffRowView from "@/views/sheets/DiffRowView";
import SheetHeader from "@/views/sheets/SheetHeader";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";

/** Rows rendered at first and added by each "show more": a long diff renders in parts. */
const PAGE_ROWS = 300;

type Props = {
  nodeId: string;
  workspaceId: string;
  files: ChangeEntry[];
  index: number;
  source: DiffSource;
  onIndexChange: (index: number) => void;
  onBack: () => void;
  onClose: () => void;
};

/** One file's unified diff inside the changes sheet, with back, previous and next. */
export default function FileDiffPanel({ nodeId, workspaceId, files, index, source, ...actions }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const file = files[index];
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");
  const diff = useQuery({
    ...fileDiffQueryOptions(nodeId, workspaceId, file?.path ?? "", source),
    enabled: isConnected && !!file,
  });
  const rows = useMemo(() => (diff.data ? toDiffRows(diff.data.oldContent, diff.data.newContent) : []), [diff.data]);
  const counts = useMemo(() => countDiffRows(rows), [rows]);
  const [shown, setShown] = useState({ path: "", count: PAGE_ROWS });
  const shownCount = shown.path === file?.path ? shown.count : PAGE_ROWS;
  const muted = { color: tokens.colors.textSecondary };
  if (!file) return null;
  const { name, folder } = splitPath(file.path);
  const remaining = rows.length - shownCount;

  return (
    <View style={styles.panel}>
      <SheetHeader onClose={actions.onClose}>
        <View style={styles.titleRow}>
          <Pressable
            onPress={actions.onBack}
            style={styles.back}
            accessibilityRole="button"
            accessibilityLabel={t("changes.backToChanges")}
          >
            <Icon icon={ArrowLeft} size="sm" color={tokens.colors.primary} />
            <Text style={[styles.backText, { color: tokens.colors.primary }]}>{t("changes.back")}</Text>
          </Pressable>
          <View style={styles.titles}>
            <Text style={[styles.name, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
              {name}
            </Text>
            <View style={styles.meta}>
              {folder ? (
                <Text style={[styles.folder, muted]} numberOfLines={1} ellipsizeMode="head">
                  {folder}
                </Text>
              ) : null}
              <ChangeTotalsText additions={counts.additions} deletions={counts.deletions} />
            </View>
          </View>
        </View>
      </SheetHeader>
      <FlatList
        data={rows.slice(0, shownCount)}
        keyExtractor={(row) => row.key}
        renderItem={({ item }) => <DiffRowView row={item} />}
        initialNumToRender={60}
        contentContainerStyle={styles.rows}
        ListEmptyComponent={
          diff.isLoading ? (
            <ActivityIndicator color={tokens.colors.primary} style={styles.status} />
          ) : (
            <Text style={[styles.statusText, muted]}>
              {diff.error ? errorText(diff.error, t) : t("changes.noLineChanges")}
            </Text>
          )
        }
        ListFooterComponent={
          remaining > 0 ? (
            <Pressable
              onPress={() => setShown({ path: file.path, count: shownCount + PAGE_ROWS })}
              style={styles.more}
              accessibilityRole="button"
            >
              <Text style={[styles.moreText, { color: tokens.colors.primary }]}>
                Show {Math.min(remaining, PAGE_ROWS)} more lines
              </Text>
            </Pressable>
          ) : undefined
        }
      />
      <View style={[styles.footer, { borderTopColor: tokens.colors.secondary }]}>
        <StepButton
          label={t("changes.previous")}
          icon={ChevronLeft}
          isDisabled={index === 0}
          onPress={() => actions.onIndexChange(index - 1)}
        />
        <Text style={[styles.position, muted]}>
          {index + 1} / {files.length}
        </Text>
        <StepButton
          label={t("changes.next")}
          icon={ChevronRight}
          iconAfter
          isDisabled={index >= files.length - 1}
          onPress={() => actions.onIndexChange(index + 1)}
        />
      </View>
    </View>
  );
}

type StepButtonProps = {
  label: string;
  icon: LucideIcon;
  /** The icon follows the label (Next) instead of leading it (Previous). */
  iconAfter?: boolean;
  isDisabled: boolean;
  onPress: () => void;
};

function StepButton({ label, icon, iconAfter = false, isDisabled, onPress }: StepButtonProps) {
  const tokens = useThemeTokens();
  const color = isDisabled ? tokens.colors.borderDefault : tokens.colors.textPrimary;
  const glyph = <Icon icon={icon} size="sm" color={color} />;
  return (
    <Pressable onPress={onPress} disabled={isDisabled} style={styles.step} accessibilityRole="button">
      {iconAfter ? null : glyph}
      <Text style={{ fontSize: 14, color }}>{label}</Text>
      {iconAfter ? glyph : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  back: { height: 44, flexDirection: "row", alignItems: "center", gap: 2, paddingRight: 6 },
  backText: { fontSize: 15 },
  titles: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontSize: 16, fontWeight: "600" },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  folder: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 11 },
  rows: { paddingVertical: 8 },
  status: { paddingVertical: 24 },
  statusText: { fontSize: 14, textAlign: "center", padding: 24 },
  more: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  moreText: { fontSize: 13, fontWeight: "600" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  step: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 8 },
  position: { fontSize: 13 },
});
