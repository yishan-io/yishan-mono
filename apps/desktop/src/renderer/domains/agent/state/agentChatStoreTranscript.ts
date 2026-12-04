import { type Draft, castDraft, current, enableMapSet, isDraft } from "immer";
import { trimSessionMessages } from "../chat/agentChatRetention";
import { getTranscriptContextTokens, projectTranscript } from "../chat/transcript/presentation";
import { composeSessionTranscript } from "../chat/transcript/session";
import { refreshSubagentSnapshotActivity } from "../chat/transcript/subagentSnapshots";
import type { AgentChatSessionData } from "./agentChatStoreSession";

enableMapSet();

/** Registers a new immutable live fact before projecting the same transaction. */
export function registerLiveMessage(session: Draft<AgentChatSessionData>, id: string, isFinal: boolean): void {
  session.transcriptLiveSources[id] = { revision: session.transcript.update + 1, isFinal };
}

/** Composes before retention, then atomically synchronizes the retained raw/model windows. */
export function refreshSessionTranscript(
  session: Draft<AgentChatSessionData>,
  shouldRetainOwnerlessRuntime = true,
): void {
  // Read current transaction facts once; original() would discard in-flight mutations.
  const snapshot = isDraft(session) ? current(session) : session;
  let { messages, streamingMessage, transcriptLiveSources } = snapshot;
  const compose = (previous = snapshot.transcript) =>
    composeSessionTranscript(
      previous,
      messages,
      streamingMessage,
      transcriptLiveSources,
      snapshot.state === "running" && snapshot.isTurnActive,
      snapshot.state !== "idle" && snapshot.state !== "error",
      shouldRetainOwnerlessRuntime,
      snapshot.subagentSessionEndedAtMs,
    );
  let transcript = compose();
  const candidate = streamingMessage ? [...messages, streamingMessage] : messages;
  const retained = trimSessionMessages(candidate);
  const retainedIds = new Set(retained.map((message) => message.id));
  const hasTrimmed = retained.length !== candidate.length;
  messages = retained.filter((message) => message.id !== streamingMessage?.id);
  if (streamingMessage && !retainedIds.has(streamingMessage.id)) streamingMessage = null;
  transcriptLiveSources = Object.fromEntries(
    Object.entries(transcriptLiveSources).filter(([id]) => retainedIds.has(id)),
  );
  session.messages = castDraft(messages);
  session.streamingMessage = castDraft(streamingMessage);
  session.transcriptLiveSources = transcriptLiveSources;
  session.unconfirmedMessageIds = Object.fromEntries(
    Object.entries(snapshot.unconfirmedMessageIds).filter(([id]) => retainedIds.has(id)),
  );
  if (hasTrimmed) transcript = compose(transcript);
  session.transcript = castDraft(transcript);
  session.presentation = castDraft(
    projectTranscript(transcript, { contextTokens: getTranscriptContextTokens(messages) }),
  );
  session.subagentSnapshots = castDraft(
    refreshSubagentSnapshotActivity(
      snapshot.subagentSnapshots,
      transcript,
      snapshot.subagentSessionEndedAtMs,
      snapshot.state === "error",
    ),
  );
}
