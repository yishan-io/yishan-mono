import type { AgentMessage, AgentModel } from "../agentChatTypes";
import type { TranscriptRow } from "./types";

/** Validated live child transcript and its explicitly reported metadata. */
export type SubagentLiveTranscript = {
  childSessionId: string;
  messages: AgentMessage[];
  thinkingLevel?: string;
  model?: AgentModel;
  status?: "queued" | "starting" | "running";
};

/** One bounded child window and what it shows. */
export type SubagentSnapshot = SubagentLiveTranscript & {
  rows: readonly TranscriptRow[];
  activity: "unknown" | "running" | "terminal" | "interrupted";
};

/** Receiver-selected detail identity; no shell reads inside store mutations. */
export type SubagentDetailTarget = {
  tabId: string;
  childSessionId: string;
  subagentParentSessionId?: string;
};

/** Optional parser metadata and explicitly selected detail receivers. */
export type SubagentSnapshotOptions = {
  metadata?: Record<string, Omit<SubagentLiveTranscript, "messages" | "childSessionId">>;
  detailTargets?: SubagentDetailTarget[];
};
