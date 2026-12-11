import { workspaceStore } from "@renderer/domains/workspace";
import type { DaemonEventPayload } from "@yishan-io/core/daemon";

type AgentRunChanged = DaemonEventPayload<"agent.run.changed">;

/**
 * What each agent last reported, by its session (a terminal or agent chat tab).
 * The workspace store shows the combined status per workspace.
 */
const statusBySession = new Map<string, { workspaceId: string; status: "running" | "waiting_input" }>();

/** Records the state an agent run reports. */
export function recordAgentStatus({ workspaceId, sessionId, state }: AgentRunChanged): void {
  const session = sessionId?.trim();
  if (!workspaceId?.trim() || !session) return;

  if (state === "started" || state === "waiting") {
    const status = state === "started" ? "running" : "waiting_input";
    statusBySession.set(session, { workspaceId: workspaceId.trim(), status });
  } else {
    statusBySession.delete(session);
  }

  publishStatuses();
}

/** Forgets the status of a session that ended: a killed agent never sends its stop hook. */
export function clearAgentStatus(sessionId: string): void {
  if (statusBySession.delete(sessionId)) publishStatuses();
}

export function resetAgentStatuses(): void {
  statusBySession.clear();
}

/** A workspace is running when any of its agents is, else waiting for input when one is. */
function publishStatuses(): void {
  const statuses: Record<string, "running" | "waiting_input"> = {};
  for (const { workspaceId, status } of statusBySession.values()) {
    if (statuses[workspaceId] !== "running") statuses[workspaceId] = status;
  }

  workspaceStore.getState().setAgentStatuses(statuses);
}
