import type { GitCommit } from "@yishan-io/core/daemon/generated";
import type { DiffSource } from "@yishan-io/core/git";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { type ChangeEntry, committedFiles } from "@/changes/changeList";
import { useThemeTokens } from "@/theme/useThemeTokens";
import BackTitle from "@/views/sheets/BackTitle";
import ChangeRow from "@/views/sheets/ChangeRow";
import CommitMetaText from "@/views/sheets/CommitMetaText";
import SheetHeader from "@/views/sheets/SheetHeader";

type Props = {
  commit: GitCommit;
  onOpenFile: (files: ChangeEntry[], index: number, source: DiffSource) => void;
  onBack: () => void;
  onClose: () => void;
};

/** One commit inside the changes sheet: the files it changed; tapping one opens its diff in that commit. */
export default function CommitPanel({ commit, onOpenFile, onBack, onClose }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const files = useMemo(() => committedFiles(commit.changedFiles), [commit]);
  const muted = { color: tokens.colors.textSecondary };
  return (
    <View style={styles.panel}>
      <SheetHeader onClose={onClose}>
        <BackTitle
          backLabel={t("changes.back")}
          backAccessibilityLabel={t("changes.backToChanges")}
          onBack={onBack}
          title={commit.subject}
        >
          <CommitMetaText commit={commit} />
        </BackTitle>
      </SheetHeader>
      <FlatList
        data={files}
        keyExtractor={(file) => file.path}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          files.length > 0 ? (
            <View style={styles.header}>
              <Text style={[styles.subject, { color: tokens.colors.textPrimary }]}>{commit.subject}</Text>
              <Text style={[styles.count, muted]}>{t("changes.files", { count: files.length })}</Text>
            </View>
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <ChangeRow
            file={item}
            onPress={() => onOpenFile(files, index, { kind: "commit", commitHash: commit.hash })}
          />
        )}
        ListEmptyComponent={<Text style={[styles.empty, muted]}>{t("changes.emptyCommit")}</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  header: { gap: 4, paddingBottom: 12 },
  subject: { fontSize: 15, fontWeight: "600" },
  count: { fontSize: 13 },
  empty: { fontSize: 14, textAlign: "center", paddingVertical: 24 },
});
