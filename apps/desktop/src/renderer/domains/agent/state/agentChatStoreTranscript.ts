import { type Draft, castDraft, current, isDraft } from "immer";
import { collectSubagentRuns, listRunningSubagents } from "../chat/subagentRuns";
import { buildTranscriptRows } from "../chat/transcript/rows";
import { refreshSubagentSnapshotActivity } from "../chat/transcript/subagentSnapshots";
import { trimSessionMessages } from "../chat/trim";
import { isAgentSessionBusy } from "../chat/types";
import { toSubagentRuns } from "../chat/ysSubagentRuns";
import type { AgentChatSessionData } from "./agentChatStoreSession";

/** Trims a session's messages and rebuilds what its transcript shows. */
export function refreshSessionTranscript(session: Draft<AgentChatSessionData>): void {
  const snapshot = isDraft(session) ? current(session) : session;
  const { state, streamingMessage } = snapshot;
  const all = streamingMessage ? [...snapshot.messages, streamingMessage] : snapshot.messages;
  const messages = trimSessionMessages(all);
  if (messages.length < all.length) {
    const ids = new Set(messages.map((message) => message.id));
    session.messages = castDraft(messages.filter((message) => message !== streamingMessage));
    if (streamingMessage && !ids.has(streamingMessage.id)) session.streamingMessage = null;
    for (const id of Object.keys(snapshot.unconfirmedMessageIds)) {
      if (!ids.has(id)) delete session.unconfirmedMessageIds[id];
    }
  }

  const endedAtMs = snapshot.subagentSessionEndedAtMs;
  const subagentRuns = keepIfEqual(snapshot.subagentRuns, {
    ...collectSubagentRuns(messages, endedAtMs),
    ...toSubagentRuns(snapshot.ysSubagentRuns),
  });
  session.subagentRuns = castDraft(subagentRuns);
  session.runningSubagents = keepIfEqual(
    snapshot.runningSubagents,
    listRunningSubagents(messages, subagentRuns, { isBusy: isAgentSessionBusy(state), endedAtMs }),
  );
  session.rows = castDraft(
    buildTranscriptRows({
      messages,
      streamingMessage: state === "idle" || state === "error" ? null : streamingMessage,
      isWorking: state === "running" && snapshot.isTurnActive,
      executions: snapshot.toolExecutions,
      subagentRuns,
      previousRows: snapshot.rows,
    }),
  );
  session.subagentSnapshots = castDraft(
    refreshSubagentSnapshotActivity(snapshot.subagentSnapshots, { ...snapshot, subagentRuns }),
  );
}

/** Most refreshes change no sub-agent; keeping the old value keeps what depends on it. */
function keepIfEqual<T>(previous: T, next: T): T {
  return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}
