import { getErrorMessage } from "@yishan-io/core";
import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import type { DiffSource } from "@yishan-io/core/git";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { type ChangeEntry, type ChangeFilter, splitPath } from "@/changes/changeList";
import { useChangeList } from "@/changes/useChangeList";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ChangeKindBadge from "@/views/sheets/ChangeKindBadge";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";
import { useWorkspaceChanges } from "@/workspaces/useWorkspaceChanges";

type Props = {
  nodeId: string;
  workspace: WorkspaceRecord;
  filter: ChangeFilter;
  onFilterChange: (filter: ChangeFilter) => void;
  onOpenFile: (files: ChangeEntry[], index: number, source: DiffSource) => void;
};

/** The workspace's changed files; tapping one opens its diff in the same sheet. */
export default function ChangesPanel({ nodeId, workspace, filter, onFilterChange, onOpenFile }: Props) {
  const tokens = useThemeTokens();
  const list = useChangeList(nodeId, workspace, filter);
  const totals = useWorkspaceChanges(nodeId, workspace);
  const muted = { color: tokens.colors.textSecondary };
  const filters: { value: ChangeFilter; label: string }[] = list.targetBranch
    ? [
        { value: "all", label: "All" },
        { value: "committed", label: "Committed" },
        { value: "uncommitted", label: `Uncommitted · ${list.uncommittedCount}` },
      ]
    : [{ value: "uncommitted", label: `Uncommitted · ${list.uncommittedCount}` }];

  return (
    <FlatList
      data={list.files}
      keyExtractor={(file) => file.path}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.header}>
          <View style={styles.summary}>
            <Text style={[styles.summaryText, muted]}>
              {list.targetBranch ? "Against " : ""}
              {list.targetBranch ? <Text style={styles.mono}>{list.targetBranch}</Text> : null}
              {list.targetBranch ? " · " : ""}
              {totals.files} {totals.files === 1 ? "file" : "files"}
            </Text>
            <ChangeTotalsText additions={totals.additions} deletions={totals.deletions} />
          </View>
          <View style={styles.filters}>
            {filters.map((option) => {
              const isSelected = option.value === (list.targetBranch ? filter : "uncommitted");
              return (
                <Pressable
                  key={option.value}
                  onPress={() => onFilterChange(option.value)}
                  style={[
                    styles.filter,
                    isSelected
                      ? { backgroundColor: tokens.colors.textPrimary, borderColor: tokens.colors.textPrimary }
                      : { backgroundColor: tokens.colors.backgroundSurface, borderColor: tokens.colors.borderDefault },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={{ fontSize: 13, color: isSelected ? tokens.colors.backgroundSurface : muted.color }}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      }
      renderItem={({ item, index }) => (
        <ChangeRow file={item} onPress={() => onOpenFile(list.files, index, list.source)} />
      )}
      ListEmptyComponent={
        list.isLoading ? (
          <ActivityIndicator color={tokens.colors.primary} />
        ) : (
          <Text style={[styles.empty, muted]}>{list.error ? getErrorMessage(list.error) : "No changes."}</Text>
        )
      }
    />
  );
}

function ChangeRow({ file, onPress }: { file: ChangeEntry; onPress: () => void }) {
  const tokens = useThemeTokens();
  const { name, folder } = splitPath(file.path);
  const isDeleted = file.kind === "deleted";
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, { backgroundColor: tokens.colors.backgroundSurface, borderColor: tokens.colors.secondary }]}
      accessibilityRole="button"
      accessibilityLabel={`${file.path}, ${file.kind}`}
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
  content: { padding: 16, paddingBottom: 40 },
  header: { gap: 12, paddingBottom: 12 },
  summary: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  summaryText: { fontSize: 14, flexShrink: 1 },
  mono: { fontFamily: MONO_FONT, fontSize: 13 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filter: { height: 30, paddingHorizontal: 12, borderRadius: 15, borderWidth: 1, justifyContent: "center" },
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
  empty: { fontSize: 14, textAlign: "center", paddingVertical: 24 },
});
