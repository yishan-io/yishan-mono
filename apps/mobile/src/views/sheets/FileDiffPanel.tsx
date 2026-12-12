import { errorText } from "@/i18n/errorText";
import { useQuery } from "@tanstack/react-query";
import type { DiffSource } from "@yishan-io/core/git";
import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { type ChangeEntry, splitPath } from "@/changes/changeList";
import { hasTextDiff } from "@/changes/fileDiff";
import { fileDiffQueryOptions } from "@/changes/queries";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import DiffDocument from "@/views/diff/DiffDocument";
import Icon from "@/views/icon/Icon";
import BackTitle from "@/views/sheets/BackTitle";
import SheetHeader from "@/views/sheets/SheetHeader";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";

type Props = {
  nodeId: string;
  workspaceId: string;
  files: ChangeEntry[];
  index: number;
  source: DiffSource;
  /** The commit the files belong to, when back leads to it and not to the workspace's changes. */
  commitShortHash?: string;
  onIndexChange: (index: number) => void;
  onBack: () => void;
  onClose: () => void;
};

type DiffInput = { path: string; oldContent: string; newContent: string };

/** What the web view has on the screen. */
type Shown = { path: string; additions: number; deletions: number };

/** One file's unified diff inside the changes sheet, with back, previous and next. */
export default function FileDiffPanel({ nodeId, workspaceId, files, index, source, commitShortHash, ...on }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const file = files[index];
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");
  const diff = useQuery({
    ...fileDiffQueryOptions(nodeId, workspaceId, file?.path ?? "", source),
    enabled: isConnected && !!file,
  });
  const [drawn, setDrawn] = useState<DiffInput | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  if (!file) return null;

  const hasText = !!diff.data && hasTextDiff(diff.data);
  // The web view keeps the previous file, hidden, until the next one is read: starting a new one is slow.
  if (
    diff.data &&
    hasText &&
    (drawn?.path !== file.path ||
      drawn.oldContent !== diff.data.oldContent ||
      drawn.newContent !== diff.data.newContent)
  ) {
    setDrawn({ path: file.path, oldContent: diff.data.oldContent, newContent: diff.data.newContent });
  }
  const isShown = hasText && shown?.path === file.path;
  const muted = { color: tokens.colors.textSecondary };
  const { name, folder } = splitPath(file.path);

  return (
    <View style={styles.panel}>
      <SheetHeader onClose={on.onClose}>
        <BackTitle
          backLabel={commitShortHash ?? t("changes.back")}
          backAccessibilityLabel={commitShortHash ? t("changes.backToCommit") : t("changes.backToChanges")}
          onBack={on.onBack}
          title={name}
        >
          {folder ? (
            <Text style={[styles.folder, muted]} numberOfLines={1} ellipsizeMode="head">
              {folder}
            </Text>
          ) : null}
          {isShown ? <ChangeTotalsText additions={shown.additions} deletions={shown.deletions} /> : null}
        </BackTitle>
      </SheetHeader>
      <View style={styles.body}>
        {drawn ? (
          <View style={[styles.panel, isShown ? null : styles.hidden]}>
            <DiffDocument
              {...drawn}
              mode={tokens.mode}
              unchangedLabel={t("changes.unchangedLines", { lines: "{lines}" })}
              noNewlineLabel={t("changes.noNewline")}
              onShown={async (path, additions, deletions) => setShown({ path, additions, deletions })}
              dom={DOM_OPTIONS}
            />
          </View>
        ) : null}
        {isShown ? null : (
          <View style={styles.status}>
            {diff.error ? (
              <Text style={[styles.statusText, muted]}>{errorText(diff.error, t)}</Text>
            ) : diff.data && !hasText ? (
              <Text style={[styles.statusText, muted]}>{t("changes.noLineChanges")}</Text>
            ) : (
              <ActivityIndicator color={tokens.colors.primary} />
            )}
          </View>
        )}
      </View>
      <View style={[styles.footer, { borderTopColor: tokens.colors.secondary }]}>
        <StepButton
          label={t("changes.previous")}
          icon={ChevronLeft}
          isDisabled={index === 0}
          onPress={() => on.onIndexChange(index - 1)}
        />
        <Text style={[styles.position, muted]}>
          {index + 1} / {files.length}
        </Text>
        <StepButton
          label={t("changes.next")}
          icon={ChevronRight}
          iconAfter
          isDisabled={index >= files.length - 1}
          onPress={() => on.onIndexChange(index + 1)}
        />
      </View>
    </View>
  );
}

const DOM_OPTIONS = { style: { flex: 1 } } as const;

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
  body: { flex: 1 },
  hidden: { opacity: 0 },
  folder: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 11 },
  status: { ...StyleSheet.absoluteFill, paddingVertical: 24 },
  statusText: { fontSize: 14, textAlign: "center", paddingHorizontal: 24 },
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
