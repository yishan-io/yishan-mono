import { agentSessionStore, recordAgentStatus } from "@renderer/domains/agent";
import { getPreference } from "@renderer/domains/preferences";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { getProjectOfWorkspace, getWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { i18n } from "@renderer/i18n";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import type { NotificationEventType } from "@shared/notifications/notificationTypes";
import type { DaemonEventPayload } from "@yishan-io/core/daemon";
import { notificationPreference } from "../queries/notificationPreference";

const DEDUPE_WINDOW_MS = 1_500;

type AgentRunChanged = DaemonEventPayload<"agent.run.changed">;
type NotifiedState = "waiting" | "finished" | "failed";

/** The notification each run state raises, and how it marks its workspace. */
const RUN_NOTIFICATIONS: Record<NotifiedState, { eventType: NotificationEventType; tone: "success" | "error" }> = {
  waiting: { eventType: "pending-question", tone: "error" },
  finished: { eventType: "run-finished", tone: "success" },
  failed: { eventType: "run-failed", tone: "error" },
};

const AGENT_NAMES: Record<string, string> = { ys: "ys", claude: "Claude Code" };

/**
 * Records agent status, marks workspaces unread and shows notifications when an agent run changes or an
 * automation notifies; returns the teardown. `subscribe` is faked in tests.
 */
export function startNotificationEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const recent = new Set<string>();
  const isRepeat = (key: string) => {
    if (recent.has(key)) return true;
    recent.add(key);
    setTimeout(() => recent.delete(key), DEDUPE_WINDOW_MS);
    return false;
  };

  const stopRuns = subscribe("agent.run.changed", (event) => {
    recordAgentStatus(event);
    if (event.state === "started" || isRepeat(`${event.sessionId}|${event.state}`)) return;
    const { tone } = RUN_NOTIFICATIONS[event.state];
    if (event.workspaceId) workspaceStore.getState().markUnread(event.workspaceId, tone);
    void notifyRun(event, event.state).catch((error: unknown) => console.error("Failed to show notification", error));
  });

  const stopAutomations = subscribe("automation.notification", ({ runId, title, body }) => {
    if (isRepeat(runId)) return;
    void showNotification({ eventType: "automation", title, body: body || undefined }).catch((error: unknown) =>
      console.error("Failed to show notification", error),
    );
  });

  return () => {
    stopRuns();
    stopAutomations();
  };
}

/** Shows a run's notification unless the user is looking at its session. */
async function notifyRun(event: AgentRunChanged, state: NotifiedState): Promise<void> {
  if (isSessionInView(event.sessionId)) return;
  const keys = `workspace.notifications.agentRun.${state}`;
  await showNotification({
    eventType: RUN_NOTIFICATIONS[state].eventType,
    title: i18n.t(`${keys}.title`),
    body: i18n.t(`${keys}.body`, { agent: AGENT_NAMES[event.agent] ?? event.agent, place: placeOf(event.workspaceId) }),
  });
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
function isSessionInView(sessionId: string): boolean {
  if (!sessionId || !document.hasFocus()) return false;
  return Boolean(
    terminalSessionStore.getState().viewedSessionIds[sessionId] ||
      agentSessionStore.getState().viewedSessionIds[sessionId],
  );
}

/** "Project / workspace" as the sidebar names them, or the workspace id when it is not listed. */
function placeOf(workspaceId: string): string {
  const workspace = workspaceId ? getWorkspace(workspaceId) : undefined;
  const name = workspace?.name.trim();
  if (!workspace || !name) return workspaceId;
  const projectName = getProjectOfWorkspace(workspace)?.name?.trim();
  return projectName ? `${projectName} / ${name}` : name;
}
