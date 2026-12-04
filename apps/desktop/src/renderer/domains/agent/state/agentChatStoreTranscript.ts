import { type Draft, castDraft, current, isDraft } from "immer";
import { trimSessionMessages } from "../chat/agentChatRetention";
import { collectSubagentRuns, listRunningSubagents } from "../chat/subagentRuns";
import { buildTranscriptRows } from "../chat/transcript/rows";
import { refreshSubagentSnapshotActivity } from "../chat/transcript/subagentSnapshots";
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

  const subagentRuns = collectSubagentRuns(messages, snapshot.subagentSessionEndedAtMs);
  const runningSubagents = listRunningSubagents(messages, subagentRuns, snapshot.subagentSessionEndedAtMs);
  // Most refreshes change nothing here; an unchanged list keeps its identity.
  if (JSON.stringify(runningSubagents) !== JSON.stringify(snapshot.runningSubagents))
    session.runningSubagents = runningSubagents;
  session.subagentRuns = castDraft(subagentRuns);
  session.rows = castDraft(
    buildTranscriptRows({
      messages,
      streamingMessage: state === "idle" || state === "error" ? null : streamingMessage,
      isWorking: state === "running" && snapshot.isTurnActive,
      executions: snapshot.toolExecutions,
      subagentRuns,
    }),
  );
  session.subagentSnapshots = castDraft(
    refreshSubagentSnapshotActivity(snapshot.subagentSnapshots, { ...snapshot, subagentRuns }),
  );
}
