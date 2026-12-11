import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { automationRunsQueryOptions } from "@/automations/queries";
import { type RunTarget, runTarget } from "@/automations/runTarget";
import { errorText } from "@/i18n/errorText";
import { useThemeTokens } from "@/theme/useThemeTokens";
import RunRow from "@/views/automations/RunRow";
import { indexWorkspaces, toDrawerProjects } from "@/workspaces/drawerSections";
import { projectsQueryOptions, ysSessionsQueryOptions } from "@/workspaces/queries";
import { openSession, openWorkspace } from "@/workspaces/workspaceActions";

/** An automation's recent runs, newest first. */
export default function RunList({ nodeId, automationId }: { nodeId: string; automationId: string }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const runs = useQuery(automationRunsQueryOptions(nodeId, automationId));
  const sessions = useQuery(ysSessionsQueryOptions(nodeId));
  const projects = useQuery(projectsQueryOptions(nodeId));
  const openWorkspaceIds = useMemo(
    () => new Set(indexWorkspaces(toDrawerProjects(projects.data ?? [])).keys()),
    [projects.data],
  );
  const open = async ({ workspaceId, sessionKey }: RunTarget) => {
    if (sessionKey) await openSession(nodeId, workspaceId, sessionKey);
    else await openWorkspace(nodeId, workspaceId);
    router.dismissTo("/");
  };
  const note = [styles.note, { color: tokens.colors.textSecondary }];

  const body = () => {
    if (runs.isPending) return <ActivityIndicator color={tokens.colors.primary} />;
    if (!runs.data) return <Text style={note}>{errorText(runs.error, t)}</Text>;
    if (runs.data.length === 0) return <Text style={note}>{t("automations.runs.empty")}</Text>;
    return runs.data.map((run) => (
      <RunRow
        key={run.id}
        run={run}
        target={runTarget(run, sessions.data ?? [], openWorkspaceIds)}
        // fire-and-forget: opening a workspace logs its own failures.
        onOpen={(target) => void open(target)}
      />
    ));
  };

  return (
    <View>
      <Text style={[styles.title, { color: tokens.colors.textSecondary }]}>{t("automations.runs.title")}</Text>
      {body()}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, paddingBottom: 8 },
  note: { fontSize: 14 },
});
