import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { chooseNode } from "@/connection/connectionActions";
import { errorText } from "@/i18n/errorText";
import { forgetOfflineNode } from "@/nodes/nodeActions";
import { type UserNode, canForgetNode, formatLastSeen, shortNodeId } from "@/nodes/nodes";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ComputerIcon from "@/views/icon/ComputerIcon";

type Props = {
  node: UserNode;
  isLastUsed: boolean;
  now: number;
};

/** One computer in the picker: its icon marked when online, id, status, daemon version; pressing it connects, holding an offline one asks to forget it. */
export default function NodeRow({ node, isLastUsed, now }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();

  const handlePress = useCallback(() => {
    // fire-and-forget: the connection state drives the next screen.
    void chooseNode(node.nodeId);
  }, [node.nodeId]);

  const name = t("nodes.computer", { id: shortNodeId(node.nodeId) });
  const forget = useMutation({
    mutationFn: () => forgetOfflineNode(node.nodeId),
    onError: (error) => Alert.alert(t("nodes.forget.failed", { name }), errorText(error, t)),
  });
  const askToForget = () =>
    Alert.alert(t("nodes.forget.title", { name }), t("nodes.forget.message"), [
      { text: t("nodes.forget.action"), style: "destructive", onPress: () => forget.mutate() },
      { text: t("common.actions.cancel"), style: "cancel" },
    ]);

  const status = node.online
    ? t("nodes.online")
    : t("nodes.offlineSeen", { time: formatLastSeen(node.lastSeenAt, now, t) });
  const details = [
    status,
    node.daemonVersion ? t("nodes.version", { version: node.daemonVersion }) : null,
    isLastUsed ? t("nodes.lastUsed") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Pressable
      accessibilityRole="button"
      onPress={handlePress}
      onLongPress={canForgetNode(node) ? askToForget : undefined}
      style={({ pressed }) => [
        styles.row,
        {
          borderColor: tokens.colors.borderDefault,
          borderRadius: tokens.shape.borderRadiusMd,
          backgroundColor: pressed ? tokens.colors.actionSelected : tokens.colors.backgroundSurface,
        },
      ]}
    >
      <ComputerIcon isOnline={node.online} size="lg" />
      <View style={styles.text}>
        <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>{name}</Text>
        <Text style={[styles.details, { color: tokens.colors.textSecondary }]}>{details}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 17,
    fontWeight: "600",
  },
  details: {
    fontSize: 14,
  },
});
