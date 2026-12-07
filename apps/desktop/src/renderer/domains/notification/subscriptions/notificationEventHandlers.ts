import { agentSessionStore, getStatusSessionId, recordAgentStatus } from "@renderer/domains/agent";
import { getPreference } from "@renderer/domains/preferences";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { getProjectOfWorkspace, getWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import type { DaemonEventPayload } from "@shared/contracts/daemonEvents";
import { notificationPreference } from "../queries/notificationPreference";

const DEDUPE_WINDOW_MS = 1_500;

type NotificationEvent = DaemonEventPayload<"notification.event">;
type NotificationEventType = NonNullable<NotificationEvent["notificationEventType"]>;

/**
 * Records agent status, marks workspaces unread and shows notifications when an
 * agent reports something; returns the teardown. `subscribe` is faked in tests.
 */
export function startNotificationEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const recentIds = new Set<string>();

  return subscribe("notification.event", (event) => {
    recordAgentStatus(event);

    if (recentIds.has(event.id)) return;
    recentIds.add(event.id);
    setTimeout(() => recentIds.delete(event.id), DEDUPE_WINDOW_MS);

    if (event.silent) return;
    if (event.workspaceId) workspaceStore.getState().markUnread(event.workspaceId, event.tone);
    void notify(event).catch((error: unknown) => console.error("Failed to show notification", error));
  });
}

/** Shows an agent event's notification unless the user is looking at its session. */
async function notify(event: NotificationEvent): Promise<void> {
  const eventType = event.notificationEventType;
  if (!eventType || isSessionInView(event)) return;
  await showNotification({ eventType, title: event.title, body: getBody(event) });
}

/** Shows the OS notification and plays the sound the user's preferences ask for this kind of event. */
export async function showNotification({
  eventType,
  title,
  body,
}: {
  eventType: NotificationEventType;
  title: string;
  body?: string;
}): Promise<void> {
  const preferences = await getPreference(notificationPreference);
  if (!preferences.enabled || !preferences.enabledEventTypes.includes(eventType)) return;

  const { notifications } = getDesktopHostBridge();
  if (preferences.osEnabled) {
    // The sound is played below, so the OS notification itself is silent.
    await notifications.show({ title, body, silent: true });
  }

  if (preferences.soundEnabled && preferences.volume > 0) {
    await notifications.playSound({ soundId: preferences.eventSounds[eventType], volume: preferences.volume });
  }
}

/** Whether the user is looking at the terminal or agent chat the event came from. */
function isSessionInView({ observerStatus }: NotificationEvent): boolean {
  const tabId = observerStatus && getStatusSessionId(observerStatus.sessionKey);
  if (!tabId || !document.hasFocus()) return false;
  return Boolean(
    terminalSessionStore.getState().viewedSessionIds[tabId] || agentSessionStore.getState().viewedSessionIds[tabId],
  );
}

/** The event's text with the workspace's name in place of its id, which is all the daemon knows here. */
function getBody({ body, workspaceId }: NotificationEvent): string | undefined {
  const workspace = workspaceId ? getWorkspace(workspaceId) : undefined;
  const name = workspace?.name.trim();
  if (!body || !workspaceId || !name) return body;
  const projectName = getProjectOfWorkspace(workspace)?.name?.trim();
  return body.replaceAll(workspaceId, () => (projectName ? `${projectName} / ${name}` : name));
}
