import { useQuery } from "@tanstack/react-query";
import { getErrorMessage } from "@yishan-io/core";
import { router } from "expo-router";
import { Settings } from "lucide-react-native";
import { useCallback } from "react";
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
        <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>Your computers</Text>
        <Pressable
          onPress={() => router.push("/settings")}
          style={styles.settings}
          accessibilityRole="button"
          accessibilityLabel="Settings"
        >
          <Icon icon={Settings} size="lg" />
        </Pressable>
      </View>
      {nodes.isPending ? <ActivityIndicator color={tokens.colors.primary} /> : null}
      {nodes.isError && !nodes.data ? (
        <>
          <Text style={[styles.message, secondaryText]}>{getErrorMessage(nodes.error)}</Text>
          <ActionButton label="Try again" onPress={handleRefresh} variant="secondary" />
        </>
      ) : null}
      {nodes.data ? (
        <FlatList
          data={nodes.data}
          keyExtractor={keyOfNode}
          renderItem={renderNode}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={nodes.isRefetching} onRefresh={handleRefresh} />}
          ListEmptyComponent={
            <Text style={[styles.message, secondaryText]}>
              No computers yet. Sign in to Yishan on a computer with remote access turned on, and it shows up here.
            </Text>
          }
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
