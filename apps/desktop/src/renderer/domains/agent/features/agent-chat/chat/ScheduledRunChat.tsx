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
    openScheduledRunSession({ sessionId, workspaceId, cwd, title });
    return () => closeAgentSession(sessionId);
  }, [sessionId, workspaceId, cwd, title]);

  return <AgentChatView sessionId={sessionId} />;
}
