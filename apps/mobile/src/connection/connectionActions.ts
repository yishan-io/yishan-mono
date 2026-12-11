import { getErrorMessage } from "@yishan-io/core";
import { type DaemonClient, type SubscribeDaemonEvent, createDaemonEventSubscriber } from "@yishan-io/core/daemon";

import { tokenManager } from "@/auth/authClient";
import { startAutomationEventSync } from "@/automations/automationEventSync";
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
import { startTaskEventSync } from "@/tasks/taskEventSync";
import { resetWorkspace } from "@/workspaces/workspaceActions";
import { startWorkspaceEventSync } from "@/workspaces/workspaceEventSync";

let activeConnection: NodeConnection | null = null;
let activeEvents: SubscribeDaemonEvent | null = null;
let stopEventSync: (() => void) | null = null;
const resyncListeners = new Set<() => void>();

const createSocket = (url: string) => new WebSocket(url);

function closeActiveConnection(): void {
  stopEventSync?.();
  stopEventSync = null;
  activeEvents = null;
  activeConnection?.dispose();
  activeConnection = null;
  resetWorkspace();
}

function handleResynced(nodeId: string): void {
  // fire-and-forget: refetching reports its own errors through the queries.
  void queryClient.invalidateQueries({ queryKey: daemonQueryKey(nodeId) });
  for (const listener of resyncListeners) listener();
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
    onResynced: () => handleResynced(nodeId),
  });
  activeConnection = connection;
  activeEvents = createDaemonEventSubscriber(connection.client);
  const stopWorkspaceSync = startWorkspaceEventSync(nodeId, activeEvents, queryClient);
  const stopTaskSync = startTaskEventSync(nodeId, activeEvents, queryClient);
  const stopAutomationSync = startAutomationEventSync(nodeId, activeEvents, queryClient);
  stopEventSync = () => {
    stopWorkspaceSync();
    stopTaskSync();
    stopAutomationSync();
  };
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

/** The daemon events of the chosen computer, by topic; throws when no computer is chosen. */
export function getDaemonEvents(): SubscribeDaemonEvent {
  if (!activeEvents) {
    throw new NoNodeChosenError();
  }
  return activeEvents;
}

/**
 * Calls the listener each time the daemon is reachable again after a drop:
 * per-connection state on the daemon (such as a session attach) must be set
 * up again. Returns the teardown.
 */
export function subscribeResync(listener: () => void): () => void {
  resyncListeners.add(listener);
  return () => resyncListeners.delete(listener);
}
