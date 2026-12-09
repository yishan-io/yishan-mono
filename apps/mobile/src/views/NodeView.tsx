import { getErrorMessage } from "@yishan-io/core";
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

const STATE_LABELS: Record<ConnectionState, string> = {
  connecting: "Connecting…",
  connected: "Connected",
  offline: "Computer offline",
  signInAgain: "Sign in again",
};

const STATE_MESSAGES: Record<ConnectionState, string> = {
  connecting: "Reaching your computer through the relay. This continues by itself when the network is back.",
  connected: "Reading the workspaces…",
  offline: "Yishan is not running on this computer, or it has no network. The app reconnects when it is back.",
  signInAgain: "Your sign-in has expired.",
};

/** Banner over the workspace while the connection is not there; what is shown may be out of date. */
const BANNERS: Record<ConnectionState, string | null> = {
  connecting: "Reconnecting… what you see may be out of date",
  connected: null,
  offline: "Computer offline · what you see may be out of date",
  signInAgain: null,
};

/** The chosen computer: its workspaces once read, else the state of the connection. */
export default function NodeView({ nodeId }: { nodeId: string }) {
  const connectionState = useConnectionStore((state) => state.connectionState);
  const { projects, sessions, error } = useWorkspaceData(nodeId);

  if (projects) {
    return <WorkspaceView nodeId={nodeId} projects={projects} sessions={sessions} banner={BANNERS[connectionState]} />;
  }
  return <ConnectionStateView nodeId={nodeId} connectionState={connectionState} error={error} />;
}

type ConnectionStateViewProps = { nodeId: string; connectionState: ConnectionState; error: unknown };

function ConnectionStateView({ nodeId, connectionState, error }: ConnectionStateViewProps) {
  const tokens = useThemeTokens();
  const textStyle = { color: tokens.colors.textPrimary };
  const secondaryText = { color: tokens.colors.textSecondary };
  const isConnected = connectionState === "connected";

  return (
    <ScreenContainer>
      <Text style={[styles.title, textStyle]}>Computer {shortNodeId(nodeId)}</Text>
      <View style={styles.stateRow}>
        {connectionState === "connecting" || (isConnected && !error) ? (
          <ActivityIndicator color={tokens.colors.primary} />
        ) : (
          <StatusDot isActive={isConnected} />
        )}
        <Text style={[styles.state, textStyle]}>{STATE_LABELS[connectionState]}</Text>
      </View>
      <Text style={[styles.message, secondaryText]}>
        {isConnected && error ? getErrorMessage(error) : STATE_MESSAGES[connectionState]}
      </Text>
      <ActionButton label="Change computer" onPress={leaveNode} variant="secondary" />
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
