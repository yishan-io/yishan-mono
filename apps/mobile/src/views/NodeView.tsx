import { errorText } from "@/i18n/errorText";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { leaveNode } from "@/connection/connectionActions";
import type { ConnectionState } from "@/connection/connectionState";
import { shortNodeId } from "@/nodes/nodes";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ActionButton from "@/views/ActionButton";
import ScreenContainer from "@/views/ScreenContainer";
import StatusDot from "@/views/StatusDot";
import WorkspaceView from "@/views/workspace/WorkspaceView";
import { useWorkspaceData } from "@/workspaces/useWorkspaceData";

/** Banner over the workspace while the connection is not there; what is shown may be out of date. */
const BANNER_KEYS: Record<ConnectionState, string | null> = {
  connecting: "connection.banner.connecting",
  connected: null,
  offline: "connection.banner.offline",
  signInAgain: null,
};

/** The chosen computer: its workspaces once read, else the state of the connection. */
export default function NodeView({ nodeId }: { nodeId: string }) {
  const connectionState = useConnectionStore((state) => state.connectionState);
  const { projects, sessions, error } = useWorkspaceData(nodeId);
  const { t } = useTranslation();
  const bannerKey = BANNER_KEYS[connectionState];

  if (projects) {
    return (
      <WorkspaceView nodeId={nodeId} projects={projects} sessions={sessions} banner={bannerKey ? t(bannerKey) : null} />
    );
  }
  return <ConnectionStateView nodeId={nodeId} connectionState={connectionState} error={error} />;
}

type ConnectionStateViewProps = { nodeId: string; connectionState: ConnectionState; error: unknown };

function ConnectionStateView({ nodeId, connectionState, error }: ConnectionStateViewProps) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const textStyle = { color: tokens.colors.textPrimary };
  const secondaryText = { color: tokens.colors.textSecondary };
  const isConnected = connectionState === "connected";

  return (
    <ScreenContainer>
      <Text style={[styles.title, textStyle]}>{t("nodes.computer", { id: shortNodeId(nodeId) })}</Text>
      <View style={styles.stateRow}>
        {connectionState === "connecting" || (isConnected && !error) ? (
          <ActivityIndicator color={tokens.colors.primary} />
        ) : (
          <StatusDot isActive={isConnected} />
        )}
        <Text style={[styles.state, textStyle]}>{t(`connection.state.${connectionState}`)}</Text>
      </View>
      <Text style={[styles.message, secondaryText]}>
        {isConnected && error ? errorText(error, t) : t(`connection.message.${connectionState}`)}
      </Text>
      <ActionButton label={t("nodes.change")} onPress={leaveNode} variant="secondary" />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 28,
    fontWeight: "700",
  },
  stateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  state: {
    fontSize: 18,
    fontWeight: "600",
  },
  message: {
    fontSize: 16,
  },
});
