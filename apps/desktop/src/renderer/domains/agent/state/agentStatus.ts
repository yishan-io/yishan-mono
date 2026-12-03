import { workspaceStore } from "@renderer/domains/workspace";
import type { DaemonEventPayload } from "@shared/contracts/daemonEvents";

type NotificationEvent = DaemonEventPayload<"notification.event">;

/**
 * What each agent last reported, by the session key of its hooks (`workspaceId:tabId:paneId`).
 * The workspace store shows the combined status per workspace.
 */
const statusBySessionKey = new Map<string, { workspaceId: string; status: "running" | "waiting_input" }>();

/** The session (a terminal or an agent chat) a hook's session key names. */
export function getStatusSessionId(sessionKey: string): string | undefined {
  const [workspaceId, tabId, paneId] = sessionKey.split(":");
  return workspaceId && tabId && paneId ? tabId : undefined;
}

/** Records the status an agent reports with a notification event. */
export function recordAgentStatus({ workspaceId, observerStatus }: NotificationEvent): void {
  const sessionKey = observerStatus?.sessionKey.trim();
  if (!workspaceId?.trim() || !sessionKey) return;

  const type = observerStatus?.normalizedEventType;
  if (type === "start" || type === "wait_input") {
    const status = type === "start" ? "running" : "waiting_input";
    statusBySessionKey.set(sessionKey, { workspaceId: workspaceId.trim(), status });
  } else {
    statusBySessionKey.delete(sessionKey);
  }

  publishStatuses();
}

/** Forgets the status of a session that ended: a killed agent never sends its stop hook. */
export function clearAgentStatus(sessionId: string): void {
  let changed = false;
  for (const sessionKey of statusBySessionKey.keys()) {
    if (getStatusSessionId(sessionKey) === sessionId) {
      statusBySessionKey.delete(sessionKey);
      changed = true;
    }
  }

  if (changed) publishStatuses();
}

export function resetAgentStatuses(): void {
  statusBySessionKey.clear();
}

/** A workspace is running when any of its agents is, else waiting for input when one is. */
function publishStatuses(): void {
  const statuses: Record<string, "running" | "waiting_input"> = {};
  for (const { workspaceId, status } of statusBySessionKey.values()) {
    if (statuses[workspaceId] !== "running") statuses[workspaceId] = status;
  }

  workspaceStore.getState().setAgentStatuses(statuses);
}
