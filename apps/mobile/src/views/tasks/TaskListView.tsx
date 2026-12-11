import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { errorText } from "@/i18n/errorText";
import { useWorkspaceStore } from "@/state/workspaceStore";
import { taskListQueryOptions } from "@/tasks/queries";
import { TASK_FILTERS, type TaskFilter, pickTaskProjectId } from "@/tasks/taskList";
import { useThemeTokens } from "@/theme/useThemeTokens";
import { Segments } from "@/views/sheets/SheetHeader";
import BackHeader from "@/views/tasks/BackHeader";
import ProjectChips from "@/views/tasks/ProjectChips";
import TaskRow from "@/views/tasks/TaskRow";
import { projectsQueryOptions } from "@/workspaces/queries";

const openTask = (taskId: string) => router.push({ pathname: "/task/[id]", params: { id: taskId } });

/** The computer's tasks of one project, open or ended; the project of the workspace shown comes first. */
export default function TaskListView({ nodeId }: { nodeId: string }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<TaskFilter>("open");
  const workspaceId = useWorkspaceStore((state) => state.workspaceId);
  const projectsQuery = useQuery(projectsQueryOptions(nodeId));
  const projects = useMemo(() => (projectsQuery.data ?? []).filter((project) => !project.hidden), [projectsQuery.data]);
  const currentProjectId =
    projects.find((project) => project.workspaces.some((workspace) => workspace.id === workspaceId))?.id ?? null;
  const projectId = pickTaskProjectId(
    projects.map((project) => project.id),
    pickedId,
    currentProjectId,
  );
  const tasks = useQuery({ ...taskListQueryOptions(nodeId, projectId ?? "", filter), enabled: projectId !== null });
  const filterOptions = TASK_FILTERS.map((value) => ({ value, label: t(`tasks.filters.${value}`) }));
  const secondary = { color: tokens.colors.textSecondary };

  const emptyText = () => {
    if (projectsQuery.isPending || tasks.isPending) return null;
    if (projectsQuery.error) return errorText(projectsQuery.error, t);
    if (!projectId) return t("tasks.noProjects");
    if (tasks.error) return errorText(tasks.error, t);
    return t(`tasks.empty.${filter}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: tokens.colors.backgroundApp }]}>
      <BackHeader title={t("tasks.title")} />
      <View style={styles.controls}>
        <ProjectChips projects={projects} pickedId={projectId} onPick={setPickedId} />
        <View style={styles.filter}>
          <Segments options={filterOptions} value={filter} onChange={setFilter} />
        </View>
      </View>
      <FlatList
        data={tasks.data ?? []}
        keyExtractor={(task) => task.id}
        renderItem={({ item }) => <TaskRow task={item} onPress={openTask} />}
        ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: tokens.colors.secondary }]} />}
        ListEmptyComponent={
          tasks.isFetching && !tasks.data ? (
            <ActivityIndicator style={styles.empty} color={tokens.colors.primary} />
          ) : (
            <Text style={[styles.empty, styles.emptyText, secondary]}>{emptyText()}</Text>
          )
        }
        refreshControl={<RefreshControl refreshing={tasks.isRefetching} onRefresh={() => void tasks.refetch()} />}
        contentContainerStyle={styles.list}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  controls: { gap: 10, paddingBottom: 8 },
  filter: { paddingHorizontal: 16 },
  list: { paddingBottom: 40 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  empty: { marginTop: 32 },
  emptyText: { paddingHorizontal: 24, fontSize: 14, textAlign: "center" },
});
