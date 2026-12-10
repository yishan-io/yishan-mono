import { errorText } from "@/i18n/errorText";
import { useQuery } from "@tanstack/react-query";
import type { WorkspacePullRequest, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { getWorkspaceTargetBranch, hasGit, livePrStatus } from "@yishan-io/core/git";
import { ArrowRight, GitPullRequest, GitPullRequestClosed } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { refreshPullRequest } from "@/changes/changeActions";
import { uncommittedFiles } from "@/changes/changeList";
import { pullRequestStateColor, pullRequestStateLabel, reviewSummary } from "@/changes/pullRequestView";
import { branchStatusQueryOptions, commitsQueryOptions, pullRequestQueryOptions } from "@/changes/queries";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { branchListQueryOptions } from "@/newWorkspace/queries";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";
import CheckList from "@/views/sheets/CheckList";
import { changeListQueryOptions } from "@/workspaces/queries";

type Props = { nodeId: string; workspace: WorkspaceRecord };

/** The workspace's branch against its target, its pull request and the PR's checks. */
export default function BranchPanel({ nodeId, workspace }: Props) {
  const { t } = useTranslation();
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");
  const enabled = isConnected && hasGit(workspace);
  const targetBranch = getWorkspaceTargetBranch(workspace);
  const commits = useQuery({
    ...commitsQueryOptions(nodeId, workspace.id, targetBranch),
    enabled: enabled && targetBranch !== "",
  });
  const status = useQuery({ ...branchStatusQueryOptions(nodeId, workspace.id), enabled });
  const changes = useQuery({ ...changeListQueryOptions(nodeId, workspace.id), enabled });
  const pullRequest = useQuery({ ...pullRequestQueryOptions(nodeId, workspace.id), enabled });
  // The project's own checkout does not record its branch; ask git which one is checked out.
  const recordedBranch = workspace.branch?.trim() ?? "";
  const branches = useQuery({ ...branchListQueryOptions(nodeId, workspace.id), enabled: enabled && !recordedBranch });
  const branch = recordedBranch || branches.data?.currentBranch || "—";

  const unpushed = status.data ? (status.data.hasUpstream ? String(status.data.aheadCount) : "—") : "…";
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card>
        <BranchLine branch={branch} target={targetBranch} />
        <View style={styles.stats}>
          <Stat
            value={commits.data ? String(commits.data.commits.length) : "…"}
            label={t("workspace.branch.commitsAhead")}
          />
          <Stat
            value={unpushed}
            label={
              status.data?.hasUpstream === false ? t("workspace.branch.notPublished") : t("workspace.branch.notPushed")
            }
          />
          <Stat
            value={changes.data ? String(uncommittedFiles(changes.data).length) : "…"}
            label={t("workspace.branch.uncommitted")}
          />
        </View>
      </Card>
      {pullRequest.isLoading ? <ActivityIndicator /> : null}
      {pullRequest.error ? <Notice text={errorText(pullRequest.error, t)} /> : null}
      {pullRequest.data?.githubStatus?.message ? <Notice text={pullRequest.data.githubStatus.message} /> : null}
      {pullRequest.data ? (
        pullRequest.data.pullRequest ? (
          <>
            <PullRequestCard nodeId={nodeId} workspaceId={workspace.id} pr={pullRequest.data.pullRequest} />
            <CheckList checks={pullRequest.data.pullRequest.checks ?? []} />
          </>
        ) : (
          <Notice text={t("workspace.branch.noPullRequest")} />
        )
      ) : null}
    </ScrollView>
  );
}

function PullRequestCard({
  nodeId,
  workspaceId,
  pr,
}: { nodeId: string; workspaceId: string; pr: WorkspacePullRequest }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [refresh, setRefresh] = useState<{ isRunning: boolean; error: string }>({ isRunning: false, error: "" });
  const muted = { color: tokens.colors.textSecondary };
  const review = reviewSummary(pr, t);
  const stateColor = pullRequestStateColor(pr, tokens);
  const onRefresh = () => {
    setRefresh({ isRunning: true, error: "" });
    refreshPullRequest(nodeId, workspaceId).then(
      () => setRefresh({ isRunning: false, error: "" }),
      (error: unknown) => setRefresh({ isRunning: false, error: errorText(error, t) }),
    );
  };
  const url = pr.url;
  return (
    <Card>
      <View style={styles.cardHeader}>
        <Text style={[styles.cardTitle, muted]}>{t("workspace.branch.pullRequest")}</Text>
        <View style={[styles.badge, { borderColor: tokens.colors.borderDefault }]}>
          <Icon
            icon={livePrStatus(pr) === "closed" ? GitPullRequestClosed : GitPullRequest}
            size="sm"
            color={stateColor}
          />
          <Text style={[styles.badgeText, { color: stateColor }]}>{pullRequestStateLabel(pr, t)}</Text>
        </View>
      </View>
      <Text style={[styles.prTitle, { color: tokens.colors.textPrimary }]}>
        #{pr.number} {pr.title ?? ""}
      </Text>
      {review ? <Text style={[styles.review, muted]}>{review}</Text> : null}
      {refresh.error ? <Text style={[styles.review, { color: tokens.colors.tag.red }]}>{refresh.error}</Text> : null}
      <View style={styles.actions}>
        <Pressable
          onPress={onRefresh}
          disabled={refresh.isRunning}
          style={[styles.action, { borderColor: tokens.colors.borderDefault }]}
          accessibilityRole="button"
        >
          {refresh.isRunning ? (
            <ActivityIndicator />
          ) : (
            <Text style={[styles.actionText, { color: tokens.colors.textPrimary }]}>{t("workspace.pr.refresh")}</Text>
          )}
        </Pressable>
        {url ? (
          <Pressable
            onPress={() => void Linking.openURL(url)}
            style={[styles.action, { borderColor: tokens.colors.borderDefault }]}
            accessibilityRole="link"
          >
            <Text style={[styles.actionText, { color: tokens.colors.textPrimary }]}>
              {t("workspace.branch.openOnGitHub")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

function BranchLine({ branch, target }: { branch: string; target: string }) {
  const tokens = useThemeTokens();
  return (
    <View style={styles.branchLine}>
      <Text style={[styles.branch, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
        {branch}
      </Text>
      {target ? (
        <>
          <Icon icon={ArrowRight} size="sm" color={tokens.colors.textSecondary} />
          <Text style={[styles.target, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
            {target}
          </Text>
        </>
      ) : null}
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const tokens = useThemeTokens();
  return (
    <View style={[styles.stat, { backgroundColor: tokens.colors.backgroundApp }]}>
      <Text style={[styles.statValue, { color: tokens.colors.textPrimary }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: tokens.colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  const tokens = useThemeTokens();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: tokens.colors.backgroundSurface, borderColor: tokens.colors.borderDefault },
      ]}
    >
      {children}
    </View>
  );
}

function Notice({ text }: { text: string }) {
  const tokens = useThemeTokens();
  return <Text style={[styles.notice, { color: tokens.colors.textSecondary }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 10 },
  branchLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  branch: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 14, fontWeight: "600" },
  target: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 14 },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, borderRadius: 8, padding: 10, gap: 2 },
  statValue: { fontSize: 20, fontWeight: "700" },
  statLabel: { fontSize: 12 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitle: { fontSize: 13, fontWeight: "600" },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  badgeText: { fontSize: 12, fontWeight: "600" },
  prTitle: { fontSize: 16, fontWeight: "600", lineHeight: 22 },
  review: { fontSize: 13 },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  actionText: { fontSize: 14, fontWeight: "500" },
  notice: { fontSize: 14, textAlign: "center", paddingVertical: 8 },
});
