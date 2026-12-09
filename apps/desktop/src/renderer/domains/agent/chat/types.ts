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

/** One summary line exposed by Pi reasoning metadata. */
export type AgentThinkingSignatureSummary = {
  type: string;
  text: string;
};

/** Optional Pi reasoning metadata attached to a thinking block. */
export type AgentThinkingSignature = {
  id?: string;
  type?: string;
  summary?: AgentThinkingSignatureSummary[];
};

/** A content block within an assistant message. Mirrors pi RPC content types. */
export type AgentContentBlock =
  | { type: "text"; text: string }
  | { type: "thinking"; thinking: string; thinkingSignature?: string | AgentThinkingSignature }
  | {
      type: "toolCall";
      id: string;
      name: string;
      arguments: Record<string, unknown>;
      /** The model is still writing the arguments: they come with the call's end. */
      isStreaming?: boolean;
    };

/** A single message in an agent conversation. */
export type AgentMessage = {
  id: string;
  role: "user" | "assistant" | "toolResult" | "custom";
  /** String for user/custom messages, content blocks for assistant, text array for tool results. */
  content: string | AgentContentBlock[];
  /** Extension-defined message type for custom messages. */
  customType?: string;
  /** Whether Pi intends the custom message to appear in the default transcript. */
  display?: boolean;
  /** Tool result metadata. */
  toolCallId?: string;
  toolName?: string;
  isError?: boolean;
  details?: Record<string, unknown>;
  /** Usage info from assistant messages. */
  usage?: {
    input: number;
    output: number;
    cacheRead?: number;
    cacheWrite?: number;
    reasoning?: number;
    total?: number;
    totalTokens?: number;
    cost?: {
      input?: number;
      output?: number;
      cacheRead?: number;
      cacheWrite?: number;
      total?: number;
    };
  };

  /** Stop reason from assistant messages. */
  stopReason?: string;
  /** Provider-supplied assistant error message when the turn stops with an error. */
  errorMessage?: string;
  timestamp?: number;
  startedAtMs?: number;
  durationMs?: number;
  /**
   * The transcript entry of a message kept under its live id (a streamed
   * assistant message); history pages name the same message by this id.
   */
  entryId?: string;
};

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
