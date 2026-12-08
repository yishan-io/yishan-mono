import { useQuery } from "@tanstack/react-query";
import { getErrorMessage } from "@yishan-io/core";
import { useCallback } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { leaveNode } from "@/connection/connectionActions";
import type { ConnectionState } from "@/connection/connectionState";
import { daemonPingQueryOptions } from "@/connection/queries";
import { shortNodeId } from "@/nodes/nodes";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ActionButton from "@/views/ActionButton";
import ScreenContainer from "@/views/ScreenContainer";
import StatusDot from "@/views/StatusDot";

const STATE_LABELS: Record<ConnectionState, string> = {
  connecting: "Connecting…",
  connected: "Connected",
  offline: "Computer offline",
  signInAgain: "Sign in again",
};

const STATE_MESSAGES: Record<ConnectionState, string> = {
  connecting: "Reaching your computer through the relay. This continues by itself when the network is back.",
  connected: "",
  offline: "Yishan is not running on this computer, or it has no network. The app reconnects when it is back.",
  signInAgain: "Your sign-in has expired.",
};

/** The chosen computer: connection state and a daemon ping through the relay. */
export default function NodeView({ nodeId }: { nodeId: string }) {
  const tokens = useThemeTokens();
  const connectionState = useConnectionStore((state) => state.connectionState);
  const isConnected = connectionState === "connected";
  const ping = useQuery({ ...daemonPingQueryOptions(nodeId), enabled: isConnected });

  const handlePingAgain = useCallback(() => {
    // fire-and-forget: the query state drives the screen.
    void ping.refetch();
  }, [ping]);

  const textStyle = { color: tokens.colors.textPrimary };
  const secondaryText = { color: tokens.colors.textSecondary };

  return (
    <ScreenContainer>
      <Text style={[styles.title, textStyle]}>Computer {shortNodeId(nodeId)}</Text>
      <View style={styles.stateRow}>
        {connectionState === "connecting" ? (
          <ActivityIndicator color={tokens.colors.primary} />
        ) : (
          <StatusDot isActive={isConnected} />
        )}
        <Text style={[styles.state, textStyle]}>{STATE_LABELS[connectionState]}</Text>
      </View>
      {STATE_MESSAGES[connectionState] ? (
        <Text style={[styles.message, secondaryText]}>{STATE_MESSAGES[connectionState]}</Text>
      ) : null}
      {isConnected && ping.data ? (
        <Text style={[styles.message, secondaryText]}>
          Daemon answered "{ping.data.status}" in {ping.data.roundTripMs} ms.
        </Text>
      ) : null}
      {isConnected && ping.isError ? (
        <Text style={[styles.message, secondaryText]}>{getErrorMessage(ping.error)}</Text>
      ) : null}
      {isConnected ? (
        <ActionButton label="Ping again" onPress={handlePingAgain} isDisabled={ping.isFetching} variant="secondary" />
      ) : null}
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
