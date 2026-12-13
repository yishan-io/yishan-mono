import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import type { SideQuestion, SideQuestionAskParams } from "@yishan-io/core/daemon/generated";
import { sideQuestionKeys } from "../queries/sideQuestionQueries";

/** Asks a new side question, or a follow-up. It returns at once; the answer comes with a change event. */
export async function askSideQuestion(params: SideQuestionAskParams): Promise<SideQuestion> {
  const asked = await daemonClient.call("sideQuestion.ask", params);
  refresh(params.sessionId);
  return asked;
}

/** Asks the last question of a side question again, after it failed or was cancelled. */
export async function retrySideQuestion({ id, sessionId }: SideQuestion): Promise<void> {
  await daemonClient.call("sideQuestion.retry", { sideQuestionId: id });
  refresh(sessionId);
}

/** Stops the question that waits for an answer. */
export async function cancelSideQuestion({ id, sessionId }: SideQuestion): Promise<void> {
  await daemonClient.call("sideQuestion.cancel", { sideQuestionId: id });
  refresh(sessionId);
}

export async function deleteSideQuestion({ id, sessionId }: SideQuestion): Promise<void> {
  await daemonClient.call("sideQuestion.delete", { sideQuestionId: id });
  refresh(sessionId);
}

function refresh(sessionId: string): void {
  void rendererQueryClient.invalidateQueries({ queryKey: sideQuestionKeys.list(getQueryScope(), sessionId) });
}
