import type { GitPullRequestCheck } from "@yishan-io/core/daemon/generated";
import { type CheckStateKind, checkStateKind } from "@yishan-io/core/git";
import type { ReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import { Check, CircleDashed, CircleSlash, LoaderCircle, type LucideIcon, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { checksSummary, sortChecks } from "@/changes/pullRequestView";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";

/** The desktop's check icons (`PullRequestStatus.tsx`); a running check spins. */
const CHECK_ICONS: Record<CheckStateKind, LucideIcon> = {
  success: Check,
  failure: X,
  running: LoaderCircle,
  waiting: CircleDashed,
  skipped: CircleSlash,
};

export function checkColor(kind: CheckStateKind, tokens: ReactNativeThemeTokens): string {
  if (kind === "success") return tokens.colors.tag.green;
  if (kind === "failure") return tokens.colors.tag.red;
  if (kind === "running") return tokens.colors.tag.amber;
  return tokens.colors.textSecondary;
}

/** The pull request's CI checks, failed first; a check with a link opens it. */
export default function CheckList({ checks }: { checks: GitPullRequestCheck[] }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const summary = checksSummary(checks, t);
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: tokens.colors.backgroundSurface, borderColor: tokens.colors.borderDefault },
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: tokens.colors.textSecondary }]}>{t("workspace.pr.checks")}</Text>
        {summary ? (
          <Text style={[styles.summary, { color: checkColor(summary.kind, tokens) }]}>{summary.text}</Text>
        ) : null}
      </View>
      {checks.length === 0 ? (
        <Text style={[styles.empty, { color: tokens.colors.textSecondary }]}>{t("workspace.pr.noChecks")}</Text>
      ) : (
        sortChecks(checks).map((check) => {
          const kind = checkStateKind(check.state);
          const url = check.url;
          return (
            <Pressable
              key={`${check.workflow ?? ""}/${check.name}`}
              onPress={url ? () => void Linking.openURL(url) : undefined}
              disabled={!url}
              style={[styles.row, { borderTopColor: tokens.colors.secondary }]}
              accessibilityLabel={t("workspace.pr.checkLabel", {
                name: check.name,
                state: t(`workspace.pr.checkState.${kind}`),
              })}
            >
              <Icon icon={CHECK_ICONS[kind]} size="sm" color={checkColor(kind, tokens)} spin={kind === "running"} />
              <Text style={[styles.name, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
                {check.workflow ? `${check.workflow} · ${check.name}` : check.name}
              </Text>
              <Text style={[styles.state, { color: tokens.colors.textSecondary }]}>{check.state.toLowerCase()}</Text>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  title: { fontSize: 13, fontWeight: "600" },
  summary: { fontSize: 13, fontWeight: "600" },
  empty: { fontSize: 14, paddingHorizontal: 14, paddingBottom: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    minHeight: 40,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  name: { flex: 1, fontSize: 14 },
  state: { fontSize: 12 },
});
