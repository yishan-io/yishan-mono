import { errorText } from "@/i18n/errorText";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Settings } from "lucide-react-native";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  type ListRenderItem,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { UserNode } from "@/nodes/nodes";
import { lastNodeQueryOptions, nodesQueryOptions } from "@/nodes/queries";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ActionButton from "@/views/ActionButton";
import NodeRow from "@/views/NodeRow";
import ScreenContainer from "@/views/ScreenContainer";
import Icon from "@/views/icon/Icon";

const keyOfNode = (node: UserNode) => node.nodeId;

/** The user's computers with their online status; choosing one connects to it. */
export default function NodePickerView() {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const nodes = useQuery(nodesQueryOptions);
  const lastNode = useQuery(lastNodeQueryOptions);
  const lastNodeId = lastNode.data ?? null;
  const now = nodes.dataUpdatedAt;

  const handleRefresh = useCallback(() => {
    // fire-and-forget: the query state drives the list.
    void nodes.refetch();
  }, [nodes]);

  const renderNode: ListRenderItem<UserNode> = useCallback(
    ({ item }) => <NodeRow node={item} isLastUsed={item.nodeId === lastNodeId} now={now} />,
    [lastNodeId, now],
  );

  const secondaryText = { color: tokens.colors.textSecondary };

  return (
    <ScreenContainer align="top">
      <View style={styles.header}>
        <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>{t("nodes.title")}</Text>
        <Pressable
          onPress={() => router.push("/settings")}
          style={styles.settings}
          accessibilityRole="button"
          accessibilityLabel={t("settings.title")}
        >
          <Icon icon={Settings} size="lg" />
        </Pressable>
      </View>
      {nodes.isPending ? <ActivityIndicator color={tokens.colors.primary} /> : null}
      {nodes.isError && !nodes.data ? (
        <>
          <Text style={[styles.message, secondaryText]}>{errorText(nodes.error, t)}</Text>
          <ActionButton label={t("common.actions.tryAgain")} onPress={handleRefresh} variant="secondary" />
        </>
      ) : null}
      {nodes.data ? (
        <FlatList
          data={nodes.data}
          keyExtractor={keyOfNode}
          renderItem={renderNode}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={nodes.isRefetching} onRefresh={handleRefresh} />}
          ListEmptyComponent={<Text style={[styles.message, secondaryText]}>{t("nodes.empty")}</Text>}
        />
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  settings: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: {
    fontSize: 28,
    fontWeight: "700",
  },
  list: {
    gap: 12,
    paddingBottom: 24,
  },
  message: {
    fontSize: 16,
  },
});
