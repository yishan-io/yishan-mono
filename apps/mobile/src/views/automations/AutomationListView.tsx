import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { automationListQueryOptions } from "@/automations/queries";
import { errorText } from "@/i18n/errorText";
import { useThemeTokens } from "@/theme/useThemeTokens";
import BackHeader from "@/views/BackHeader";
import ProjectChips from "@/views/ProjectChips";
import AutomationRow from "@/views/automations/AutomationRow";
import { useProjectChoice } from "@/workspaces/useProjectChoice";

const openAutomation = (id: string) => router.push({ pathname: "/automation/[id]", params: { id } });

/** The computer's automations of one project; the project of the workspace shown comes first. */
export default function AutomationListView({ nodeId }: { nodeId: string }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const choice = useProjectChoice(nodeId);
  const { projectId } = choice;
  const automations = useQuery({
    ...automationListQueryOptions(nodeId, projectId ?? ""),
    enabled: projectId !== null,
  });
  const isLoading = choice.isPending || automations.isLoading;

  const emptyText = () => {
    if (choice.error) return errorText(choice.error, t);
    if (!projectId) return t("automations.noProjects");
    if (automations.error) return errorText(automations.error, t);
    return t("automations.empty");
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: tokens.colors.backgroundApp }]}>
      <BackHeader title={t("automations.title")} />
      <View style={styles.controls}>
        <ProjectChips projects={choice.projects} pickedId={projectId} onPick={choice.pickProject} />
      </View>
      <FlatList
        data={automations.data ?? []}
        keyExtractor={(automation) => automation.id}
        renderItem={({ item }) => <AutomationRow automation={item} onPress={openAutomation} />}
        ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: tokens.colors.secondary }]} />}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator style={styles.empty} color={tokens.colors.primary} />
          ) : (
            <Text style={[styles.empty, styles.emptyText, { color: tokens.colors.textSecondary }]}>{emptyText()}</Text>
          )
        }
        refreshControl={
          <RefreshControl refreshing={automations.isRefetching} onRefresh={() => void automations.refetch()} />
        }
        contentContainerStyle={styles.list}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  controls: { paddingBottom: 8 },
  list: { paddingBottom: 40 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  empty: { marginTop: 32 },
  emptyText: { paddingHorizontal: 24, fontSize: 14, textAlign: "center" },
});
