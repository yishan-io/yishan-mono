import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import type { ConversationPoint, ConversationPointRefreshParams } from "@yishan-io/core/daemon/generated";
import { pointKeys } from "../queries/pointQueries";

/** Hides a point; nothing else changes, and the agent is not told. */
export async function dismissPoint({ id, sessionId }: ConversationPoint): Promise<void> {
  await daemonClient.call("points.dismiss", { pointId: id });
  refresh(sessionId);
}

/** Shows a dismissed point again. */
export async function restorePoint({ id, sessionId }: ConversationPoint): Promise<void> {
  await daemonClient.call("points.restore", { pointId: id });
  refresh(sessionId);
}

/** Asks the daemon to read what the chat added since its list was made; it says when it is done. */
export async function refreshPoints(params: ConversationPointRefreshParams): Promise<void> {
  await daemonClient.call("points.refresh", params);
}

function refresh(sessionId: string): void {
  void rendererQueryClient.invalidateQueries({ queryKey: pointKeys.list(getQueryScope(), sessionId) });
}
