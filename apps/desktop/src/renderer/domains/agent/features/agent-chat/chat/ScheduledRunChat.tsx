import { useEffect } from "react";
import { closeAgentSession, openScheduledRunSession } from "../../../runtime/agentSessions";
import { AgentChatView } from "./AgentChatView";

type Props = {
  sessionId: string;
  workspaceId: string;
  cwd: string;
  title: string;
};

/**
 * Shows a scheduled job run's session, read-only. The session is opened while
 * it is shown and let go when it is not: the daemon stops a finished run's
 * session, and only detaches the view of one still running.
 */
export function ScheduledRunChat({ sessionId, workspaceId, cwd, title }: Props) {
  useEffect(() => {
    const pending = pendingCloses.get(sessionId);
    if (pending !== undefined) {
      clearTimeout(pending);
      pendingCloses.delete(sessionId);
    }
    openScheduledRunSession({ sessionId, workspaceId, cwd, title });
    return () => {
      pendingCloses.set(
        sessionId,
        setTimeout(() => {
          pendingCloses.delete(sessionId);
          closeAgentSession(sessionId);
        }, 0),
      );
    };
  }, [sessionId, workspaceId, cwd, title]);

  return <AgentChatView sessionId={sessionId} />;
}

/**
 * Closes waiting one tick, by session id. A view mounted again at once (React
 * runs an effect twice in development) cancels its close: closing would stop
 * the session and, when the stop returns, drop the state of the view that
 * reopened it, which then waits for its history forever.
 */
const pendingCloses = new Map<string, ReturnType<typeof setTimeout>>();
