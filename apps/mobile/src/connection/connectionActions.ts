import { getErrorMessage } from "@yishan-io/core";
import type { DaemonClient } from "@yishan-io/core/daemon";

import { tokenManager } from "@/auth/authClient";
import { RELAY_BASE_URL } from "@/config";
import type { ConnectionState } from "@/connection/connectionState";
import { NoNodeChosenError } from "@/connection/errors";
import { NodeConnection } from "@/connection/nodeConnection";
import { daemonQueryKey } from "@/connection/queryKeys";
import { lastNodeStorage } from "@/nodes/lastNodeStorage";
import { lastNodeQueryKey } from "@/nodes/queryKeys";
import { queryClient } from "@/queryClient";
import { useAuthStore } from "@/state/authStore";
import { useConnectionStore } from "@/state/connectionStore";

let activeConnection: NodeConnection | null = null;

const createSocket = (url: string) => new WebSocket(url);

function closeActiveConnection(): void {
  activeConnection?.dispose();
  activeConnection = null;
}

function handleStateChange(nodeId: string, state: ConnectionState): void {
  if (state === "signInAgain") {
    // The connection stopped itself; it opens again after the next sign-in (restoreLastNode).
    closeActiveConnection();
    useConnectionStore.getState().setSelectedNode(null);
    useAuthStore.getState().setStatus("expired");
    return;
  }
  if (useConnectionStore.getState().selectedNodeId === nodeId) {
    useConnectionStore.getState().setConnectionState(state);
  }
}

function connect(nodeId: string): void {
  closeActiveConnection();
  useConnectionStore.getState().setSelectedNode(nodeId);
  const connection = new NodeConnection({
    relayBaseUrl: RELAY_BASE_URL,
    nodeId,
    getAccessToken: () => tokenManager.getAccessToken(),
    createSocket,
    onStateChange: (state) => handleStateChange(nodeId, state),
    // fire-and-forget: refetching reports its own errors through the queries.
    onResynced: () => void queryClient.invalidateQueries({ queryKey: daemonQueryKey(nodeId) }),
  });
  activeConnection = connection;
  connection.start();
}

/** Connects to the chosen computer and remembers it for the next start. */
export async function chooseNode(nodeId: string): Promise<void> {
  connect(nodeId);
  queryClient.setQueryData(lastNodeQueryKey, nodeId);
  try {
    await lastNodeStorage.save(nodeId);
  } catch (error) {
    console.warn(`Remembering the chosen computer failed: ${getErrorMessage(error)}`);
  }
}

/** Connects to the computer chosen last time, if there is one. */
export async function restoreLastNode(): Promise<void> {
  try {
    const nodeId = await lastNodeStorage.load();
    if (nodeId) {
      connect(nodeId);
    }
  } catch (error) {
    console.warn(`Reading the last chosen computer failed: ${getErrorMessage(error)}`);
  }
}

/** Disconnects and goes back to the picker; the last choice is kept. */
export function leaveNode(): void {
  closeActiveConnection();
  useConnectionStore.getState().setSelectedNode(null);
}

/** Disconnects and forgets the last choice (sign-out: the next account has other computers). */
export async function forgetNode(): Promise<void> {
  leaveNode();
  queryClient.removeQueries({ queryKey: daemonQueryKey() });
  queryClient.removeQueries({ queryKey: lastNodeQueryKey });
  try {
    await lastNodeStorage.clear();
  } catch (error) {
    console.warn(`Forgetting the last chosen computer failed: ${getErrorMessage(error)}`);
  }
}

/** Checks the connection at once, e.g. when the app returns to the foreground. */
export function probeConnection(): void {
  activeConnection?.probe();
}

/** The daemon client of the chosen computer; throws when no computer is chosen. */
export function getDaemonClient(): DaemonClient {
  if (!activeConnection) {
    throw new NoNodeChosenError();
  }
  return activeConnection.client;
}

/** Result of `pingDaemon`. */
export type DaemonPing = { status: string; roundTripMs: number };

/** Pings the chosen computer's daemon through the relay and measures the round trip. */
export async function pingDaemon(): Promise<DaemonPing> {
  const startedAt = Date.now();
  const result = await getDaemonClient().call("daemon.ping");
  return { status: result.status, roundTripMs: Date.now() - startedAt };
}
