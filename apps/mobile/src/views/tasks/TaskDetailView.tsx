import { useQuery } from "@tanstack/react-query";
import { isNotFoundError } from "@yishan-io/core/daemon";
import type { Details } from "@yishan-io/core/daemon/generated";
import { ExternalLink, FolderGit2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { errorText } from "@/i18n/errorText";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { taskDetailsQueryOptions } from "@/tasks/queries";
import { TASK_DOCUMENTS } from "@/tasks/taskList";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";
import ProjectIcon from "@/views/icon/ProjectIcon";
import BackHeader from "@/views/tasks/BackHeader";
import TaskBadges from "@/views/tasks/TaskBadges";
import TaskDocumentSection, { TaskSection } from "@/views/tasks/TaskDocumentSection";

type Props = { nodeId: string; taskId: string };

/** One task, read only: its brief, plan, notes and outcome, its issue link and the workspaces it is linked to. */
export default function TaskDetailView({ nodeId, taskId }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const details = useQuery(taskDetailsQueryOptions(nodeId, taskId));
  const task = details.data?.task;

  const body = () => {
    if (details.isPending) return <ActivityIndicator style={styles.state} color={tokens.colors.primary} />;
    if (!details.data) {
      const message = isNotFoundError(details.error) ? t("tasks.notFound") : errorText(details.error, t);
      return <Text style={[styles.state, { color: tokens.colors.textSecondary }]}>{message}</Text>;
    }
    return <TaskContent nodeId={nodeId} details={details.data} />;
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: tokens.colors.backgroundApp }]}>
      <BackHeader title={task?.key ?? t("tasks.title")} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={details.isRefetching} onRefresh={() => void details.refetch()} />}
      >
        {body()}
      </ScrollView>
    </SafeAreaView>
  );
}

function TaskContent({ nodeId, details }: { nodeId: string; details: Details }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { task, project, workspaces } = details;
  const primary = { color: tokens.colors.textPrimary };
  const secondary = { color: tokens.colors.textSecondary };
  const externalUrl = task.externalUrl;
  return (
    <>
      <View style={styles.head}>
        <Text style={[styles.title, primary]} selectable>
          {task.title}
        </Text>
        <TaskBadges status={task.status} priority={task.priority} tags={task.tags} />
        {project ? (
          <View style={styles.line}>
            <ProjectIcon icon={project.icon} color={project.color} size="sm" />
            <Text style={[styles.lineText, secondary]}>{project.name}</Text>
          </View>
        ) : null}
        {externalUrl ? (
          <Pressable style={styles.line} onPress={() => void Linking.openURL(externalUrl)} accessibilityRole="link">
            <Icon icon={ExternalLink} size="sm" color={tokens.colors.primary} />
            <Text style={[styles.lineText, { color: tokens.colors.primary }]} numberOfLines={1}>
              {t("tasks.externalLink")} · {externalUrl}
            </Text>
          </Pressable>
        ) : null}
        {workspaces.map((workspace) => (
          <View key={workspace.id} style={styles.line}>
            <Icon icon={FolderGit2} size="sm" color={tokens.colors.textSecondary} />
            <Text style={[styles.lineText, styles.mono, secondary]} numberOfLines={1}>
              {workspace.name}
              {workspace.status === "closed" ? ` · ${t("tasks.workspaceClosed")}` : ""}
            </Text>
          </View>
        ))}
      </View>
      <TaskSection title={t("tasks.documents.description")} text={task.description} />
      {TASK_DOCUMENTS.map((document) => (
        <TaskDocumentSection key={document} nodeId={nodeId} taskId={task.id} document={document} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 48, gap: 16 },
  state: { marginTop: 32, textAlign: "center", fontSize: 14 },
  head: { gap: 8 },
  title: { fontSize: 20, fontWeight: "700" },
  line: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 28 },
  lineText: { flexShrink: 1, fontSize: 13 },
  mono: { fontFamily: MONO_FONT },
});
