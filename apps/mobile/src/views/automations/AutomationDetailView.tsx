import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isNotFoundError } from "@yishan-io/core/daemon";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { automationQueryOptions } from "@/automations/queries";
import { automationQueryKeys } from "@/automations/queryKeys";
import { errorText } from "@/i18n/errorText";
import { useThemeTokens } from "@/theme/useThemeTokens";
import BackHeader from "@/views/BackHeader";
import AutomationControls from "@/views/automations/AutomationControls";
import AutomationFields from "@/views/automations/AutomationFields";
import AutomationSummary from "@/views/automations/AutomationSummary";
import RunList from "@/views/automations/RunList";

type Props = { nodeId: string; automationId: string };

/** One automation: its state, pause, resume and run now, what it is set up to do and its recent runs. */
export default function AutomationDetailView({ nodeId, automationId }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const query = useQuery(automationQueryOptions(nodeId, automationId));
  // Deleted on the computer while shown: what was read before is no longer true.
  const automation = isNotFoundError(query.error) ? undefined : query.data;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: automationQueryKeys.all(nodeId) });

  const body = () => {
    if (query.isPending) return <ActivityIndicator style={styles.state} color={tokens.colors.primary} />;
    if (!automation) {
      const message = isNotFoundError(query.error) ? t("automations.notFound") : errorText(query.error, t);
      return <Text style={[styles.state, { color: tokens.colors.textSecondary }]}>{message}</Text>;
    }
    return (
      <>
        <AutomationSummary automation={automation} />
        <AutomationControls nodeId={nodeId} automation={automation} />
        <AutomationFields automation={automation} />
        <RunList nodeId={nodeId} automationId={automationId} />
      </>
    );
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: tokens.colors.backgroundApp }]}>
      <BackHeader title={automation?.name ?? t("automations.title")} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} />}
      >
        {body()}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 48, gap: 20 },
  state: { marginTop: 32, fontSize: 14, textAlign: "center" },
});
