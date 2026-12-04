/**
 * Opens the agent chat of a task run: a workspace created to run a task reports the run's pi
 * session in `workspace.create.completed`, and the chat for it opens in that workspace.
 */
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { agentSessionStore } from "../state/agentSessionStore";

/** Starts opening task-run chats; `subscribe` is the daemon event source (tests pass a fake). */
export function startAgentTaskRunSessions(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  return subscribe("workspace.create.completed", ({ workspaceId, worktreePath, taskRunSessionId, taskRunTitle }) => {
    if (!taskRunSessionId || !worktreePath) {
      return;
    }
    agentSessionStore
      .getState()
      .open({ workspaceId, title: taskRunTitle, cwd: worktreePath, sessionId: taskRunSessionId, agent: "pi" });
  });
}
