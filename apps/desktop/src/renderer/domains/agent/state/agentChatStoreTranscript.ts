import { buildTranscriptRows } from "@yishan-io/core/agentChat";
import { type Draft, castDraft, current, isDraft } from "immer";
import { listRunningSubagents } from "../chat/subagentRuns";
import { trimSessionMessages } from "../chat/trim";
import { isAgentSessionBusy } from "../chat/types";
import { toSubagentRuns } from "../chat/ysSubagentRuns";
import type { AgentChatSessionData } from "./agentChatStoreSession";

/** Trims a session's messages and rebuilds what its transcript shows. */
export function refreshSessionTranscript(session: Draft<AgentChatSessionData>): void {
  const snapshot = isDraft(session) ? current(session) : session;
  const { state, streamingMessage } = snapshot;
  const all = streamingMessage ? [...snapshot.messages, streamingMessage] : snapshot.messages;
  const messages = trimSessionMessages(all, snapshot.keepFromMessageId);
  if (messages.length < all.length) {
    const ids = new Set(messages.map((message) => message.id));
    session.messages = castDraft(messages.filter((message) => message !== streamingMessage));
    if (streamingMessage && !ids.has(streamingMessage.id)) session.streamingMessage = null;
    for (const id of Object.keys(snapshot.unconfirmedMessageIds)) {
      if (!ids.has(id)) delete session.unconfirmedMessageIds[id];
    }
  }

  const subagentRuns = keepIfEqual(snapshot.subagentRuns, toSubagentRuns(snapshot.ysSubagentRuns));
  session.subagentRuns = castDraft(subagentRuns);
  session.runningSubagents = keepIfEqual(
    snapshot.runningSubagents,
    listRunningSubagents(messages, subagentRuns, { isBusy: isAgentSessionBusy(state) }),
  );
  session.rows = castDraft(
    buildTranscriptRows({
      messages,
      streamingMessage: state === "idle" || state === "error" ? null : streamingMessage,
      isWorking: state === "running" && snapshot.isTurnActive,
      executions: snapshot.toolExecutions,
      subagentRuns,
      backgroundCommands: snapshot.backgroundCommands,
      previousRows: snapshot.rows,
    }),
  );
}

/** Most refreshes change no sub-agent; keeping the old value keeps what depends on it. */
function keepIfEqual<T>(previous: T, next: T): T {
  return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}
