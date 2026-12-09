import type { UIAnswer } from "@yishan-io/core/daemon/generated";

import { getDaemonClient } from "@/connection/connectionActions";

/** Sends a message to the session; while the agent works it steers the running turn, as on the desktop. */
export async function sendMessage(sessionId: string, text: string, isWorking: boolean): Promise<void> {
  await getDaemonClient().call("agentSession.prompt", {
    sessionId,
    text,
    delivery: isWorking ? "steer" : "auto",
  });
}

/** Stops the agent's running turn. */
export async function stopTurn(sessionId: string): Promise<void> {
  await getDaemonClient().call("agentSession.abort", { sessionId });
}

/** Answers the question or approval the agent waits on. */
export async function answerRequest(sessionId: string, requestId: string, answer: UIAnswer): Promise<void> {
  await getDaemonClient().call("agentSession.respondUi", { sessionId, requestId, answer });
}
