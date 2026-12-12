import { errorText } from "@/i18n/errorText";
import type { GitCommit, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import type { DiffSource } from "@yishan-io/core/git";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import type { ChangeEntry, ChangesView } from "@/changes/changeList";
import { useChangeList } from "@/changes/useChangeList";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ChangeRow from "@/views/sheets/ChangeRow";
import CommitRow from "@/views/sheets/CommitRow";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";
import { useWorkspaceChanges } from "@/workspaces/useWorkspaceChanges";

type Props = {
  nodeId: string;
  workspace: WorkspaceRecord;
  view: ChangesView;
  onViewChange: (view: ChangesView) => void;
  onOpenFile: (files: ChangeEntry[], index: number, source: DiffSource) => void;
  onOpenCommit: (commit: GitCommit) => void;
};

/** The workspace's changed files or the branch's commits; tapping one opens it in the same sheet. */
export default function ChangesPanel({ nodeId, workspace, view, onViewChange, ...on }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const list = useChangeList(nodeId, workspace, view === "commits" ? "all" : view);
  const totals = useWorkspaceChanges(nodeId, workspace);
  const muted = { color: tokens.colors.textSecondary };
  const views: { value: ChangesView; label: string }[] = list.targetBranch
    ? [
        { value: "all", label: t("changes.filter.all") },
        { value: "committed", label: t("changes.filter.committed") },
        { value: "uncommitted", label: t("changes.filter.uncommitted", { count: list.uncommittedCount }) },
        { value: "commits", label: t("changes.filter.commits", { count: list.commits.length }) },
      ]
    : [{ value: "uncommitted", label: t("changes.filter.uncommitted", { count: list.uncommittedCount }) }];

  const selectedView = list.targetBranch ? view : "uncommitted";
  const header = (
    <View style={styles.header}>
      <View style={styles.summary}>
        <Text style={[styles.summaryText, muted]}>
          {list.targetBranch ? t("changes.against") : ""}
          {list.targetBranch ? <Text style={styles.mono}>{list.targetBranch}</Text> : null}
          {list.targetBranch ? " · " : ""}
          {t("changes.files", { count: totals.files })}
        </Text>
        <ChangeTotalsText additions={totals.additions} deletions={totals.deletions} />
      </View>
      <View style={styles.filters}>
        {views.map((option) => {
          const isSelected = option.value === selectedView;
          return (
            <Pressable
              key={option.value}
              onPress={() => onViewChange(option.value)}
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
  );
  const empty = list.isLoading ? (
    <ActivityIndicator color={tokens.colors.primary} />
  ) : (
    <Text style={[styles.empty, muted]}>
      {list.error ? errorText(list.error, t) : t(selectedView === "commits" ? "changes.noCommits" : "changes.empty")}
    </Text>
  );

  if (selectedView === "commits") {
    return (
      <FlatList
        key="commits"
        data={list.commits}
        keyExtractor={(commit) => commit.hash}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        renderItem={({ item }) => <CommitRow commit={item} onPress={() => on.onOpenCommit(item)} />}
        ListEmptyComponent={empty}
      />
    );
  }
  return (
    <FlatList
      key="files"
      data={list.files}
      keyExtractor={(file) => file.path}
      contentContainerStyle={styles.content}
      ListHeaderComponent={header}
      renderItem={({ item, index }) => (
        <ChangeRow file={item} onPress={() => on.onOpenFile(list.files, index, list.source)} />
      )}
      ListEmptyComponent={empty}
    />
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
  empty: { fontSize: 14, textAlign: "center", paddingVertical: 24 },
});
