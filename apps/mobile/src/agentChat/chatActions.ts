import type { RequestAnswers } from "@yishan-io/core/agentChat";
import { isForbiddenError } from "@yishan-io/core/daemon";
import type { AgentSessionModelInfo } from "@yishan-io/core/daemon/generated";

import { ThinkingLevelUnavailableError } from "@/agentChat/errors";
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

/** Answers the question, the set of questions or the approval the agent waits on. */
export async function answerRequest(sessionId: string, requestId: string, answers: RequestAnswers): Promise<void> {
  await getDaemonClient().call("agentSession.respondUi", { sessionId, requestId, ...answers });
}

/** Switches the session's model; the session's events bring the change to the phone and the desktop. */
export async function chooseModel(sessionId: string, model: AgentSessionModelInfo): Promise<void> {
  await getDaemonClient().call("agentSession.setModel", {
    sessionId,
    model: { provider: model.provider, id: model.id },
  });
}

/**
 * Sets the session's thinking level. A computer on Yishan 0.30 or older refuses it through the relay: that says to
 * update, and the level stays as it was.
 */
export async function chooseThinkingLevel(sessionId: string, level: string): Promise<void> {
  try {
    await getDaemonClient().call("agentSession.setThinkingLevel", { sessionId, level });
  } catch (error) {
    if (isForbiddenError(error)) throw new ThinkingLevelUnavailableError();
    throw error;
  }
}
