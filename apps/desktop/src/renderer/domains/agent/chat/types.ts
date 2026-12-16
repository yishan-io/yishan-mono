import type { UIQuestion } from "@yishan-io/core/daemon/generated";

/** Status of an agent chat session. */
export type AgentSessionState = "starting" | "running" | "compacting" | "idle" | "error";

/** Bounded Pi compaction causes exposed to the chat UI. */
export type AgentCompactionReason = "manual" | "threshold" | "overflow" | null;

/** Returns whether Pi is still processing or compacting a chat session. */
export function isAgentSessionBusy(state: AgentSessionState | undefined): boolean {
  return state === "running" || state === "compacting";
}

export type AgentPendingUiOption = {
  index?: number;
  value: string;
  label: string;
  description?: string;
};

/** One pending RPC extension UI request that requires a desktop response. */
export type AgentPendingUiRequest = {
  id: string;
  method: "select" | "confirm" | "input" | "editor";
  title: string;
  message?: string;
  options?: AgentPendingUiOption[];
  placeholder?: string;
  prefill?: string;
  allowFreeform?: boolean;
  selectionMode?: "single" | "multiple";
  /** The role of the subagent that asks; absent when the chat's own agent asks. */
  originRole?: string;
  /** Every question of a set, when several are asked together; the fields above describe the first one. */
  questions?: UIQuestion[];
};

export type AgentPendingUiAutoResponse = {
  sourceRequestId: string;
  targetMethod: "input" | "editor";
  value: string;
};

/** Live UI state of one sub-agent cancel request. */
export type AgentSubagentCancelState = {
  status: "cancelling" | "failed";
};

export type {
  AgentContentBlock,
  AgentMessage,
  AgentThinkingSignature,
  AgentThinkingSignatureSummary,
} from "@yishan-io/core/agentChat";

/** An AI model available for selection. */
export type AgentModel = {
  id: string;
  name: string;
  provider?: string;
  /** The custom endpoint's name when `custom`; otherwise the provider catalog names the provider. */
  providerName?: string;
  /** Served by a custom endpoint the user set up (LiteLLM, a company gateway). */
  custom?: boolean;
  contextWindow?: number;
  reasoning?: boolean;
  /** Per-level provider mapping; a null value marks the level as unsupported. */
  thinkingLevelMap?: Record<string, string | null>;
  /** The provider's value for a level whose name differs from the canonical one. */
  thinkingLevelLabels?: Record<string, string>;
};

/** Streaming delta event from pi RPC. */
export type AgentStreamEvent =
  | { type: "start" }
  | { type: "text_start"; contentIndex: number }
  | { type: "text_delta"; contentIndex: number; delta: string }
  | { type: "text_end"; contentIndex: number; content: string }
  | { type: "thinking_start"; contentIndex: number }
  | { type: "thinking_delta"; contentIndex: number; delta: string }
  | { type: "thinking_end"; contentIndex: number; content: string }
  | { type: "toolcall_start"; contentIndex: number; toolCallId: string; toolName: string }
  | { type: "toolcall_delta"; contentIndex: number; toolCallId: string; delta: string }
  | {
      type: "toolcall_end";
      contentIndex: number;
      toolCallId: string;
      toolCall: { id: string; name: string; arguments: Record<string, unknown> };
    }
  | { type: "done"; reason: string }
  | { type: "error"; reason: string };

/** Queue state for steering and follow-up messages. */
/** Authoritative cumulative usage and current context data from Pi get_session_stats. */
export type AgentSessionStats = {
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
  cost: number;
  contextUsage?: { tokens: number | null; contextWindow: number; percent: number | null };
};

export type AgentQueueState = {
  steering: string[];
  followUp: string[];
};
