/**
 * Wire DTOs of the Yishan agent session protocol (agentSession.* methods and
 * agent.session.event notifications). The specification is
 * .my-context/architecture/ys-agent-session-protocol.md; the daemon side is
 * apps/cli/internal/rpc/agent_session_*.go. Change all three together.
 */

/** Protocol version this desktop speaks. */
export const AGENT_SESSION_PROTOCOL = 1;

/** Frontend event topic of session events. */
export const AGENT_SESSION_EVENT_TOPIC = "agent.session.event";

// ─── errors ──────────────────────────────────────────────────────────────────

/** Machine-readable reason carried in an agentSession.* RPC error's data. */
export type AgentSessionErrorReason =
  | "SESSION_NOT_FOUND"
  | "SESSION_EXISTS"
  | "SESSION_STOPPING"
  | "INVALID_PARAMS"
  | "PROTOCOL_MISMATCH"
  | "NOTHING_TO_COMPACT"
  | "MODEL_NOT_FOUND"
  | "PROVIDER_NOT_CONFIGURED"
  | "UI_REQUEST_EXPIRED"
  | "ABORT_TIMEOUT"
  | "HOST_FAILURE"
  | "WORKSPACE_CLOSING"
  | "LOGIN_UNSUPPORTED"
  | "LOGIN_IN_PROGRESS"
  | "LOGIN_NOT_FOUND";

// ─── shared values ───────────────────────────────────────────────────────────

/** A model named by provider and id. */
export type AgentModelRef = { provider: string; id: string };

/** A model the daemon can run. */
export type AgentModelInfo = {
  provider: string;
  id: string;
  name: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  reasoning: boolean;
  supportsImages: boolean;
};

/** An image attached to a prompt. */
export type AgentPromptImage = { data: string; mimeType: string };

/** Prompts waiting behind the running turn. */
export type AgentPromptQueue = { steering: string[]; followUp: string[] };

/** How a prompt is delivered relative to a running turn. */
export type AgentPromptDelivery = "auto" | "steer" | "followUp";

/** What happened to an accepted prompt. */
export type AgentPromptDisposition = "started" | "queued" | "handled";

/** Token usage of one message or a whole session. */
export type AgentUsage = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens: number;
  costUsd?: number;
};

/** A session's current state; the last three ids are set for child (subagent) sessions. */
export type AgentSessionSnapshot = {
  protocol: number;
  sessionId: string;
  parentSessionId?: string;
  runId?: string;
  role?: string;
  seq: number;
  cwd: string;
  name?: string;
  sessionFile?: string;
  model?: AgentModelInfo;
  thinkingLevel: string;
  isStreaming: boolean;
  queue: AgentPromptQueue;
  pendingUiRequest?: AgentUiRequest;
};

/** Outcome of a compaction. */
export type AgentCompactionResult = { summary: string; firstKeptEntryId: string; tokensBefore: number };

/** Message and token counts of a session. */
export type AgentSessionStats = {
  messages: number;
  userMessages: number;
  assistantMessages: number;
  toolCalls: number;
  tokens: AgentUsage;
  contextWindowUsed?: number;
};

// ─── messages ────────────────────────────────────────────────────────────────

/** Text content. */
export type AgentTextBlock = { type: "text"; text: string };
/** Model reasoning content. */
export type AgentThinkingBlock = { type: "thinking"; thinking: string; redacted?: boolean };
/** A tool call made by the model. */
export type AgentToolCallBlock = { type: "toolCall"; id: string; name: string; arguments: unknown };
/** Image content. */
export type AgentImageBlock = { type: "image"; data: string; mimeType: string };

/** Fields every message carries; entryId appears once the message is persisted. */
type AgentMessageIdentity = { messageId: string; entryId?: string; timestamp: number };

/** One transcript message, discriminated by role. */
export type AgentSessionMessage =
  | (AgentMessageIdentity & { role: "user"; content: (AgentTextBlock | AgentImageBlock)[] })
  | (AgentMessageIdentity & {
      role: "assistant";
      content: (AgentTextBlock | AgentThinkingBlock | AgentToolCallBlock)[];
      provider: string;
      model: string;
      usage?: AgentUsage;
      stopReason?: "stop" | "length" | "toolUse" | "error" | "aborted";
      errorMessage?: string;
      durationMs?: number;
    })
  | (AgentMessageIdentity & {
      role: "toolResult";
      toolCallId: string;
      toolName: string;
      content: (AgentTextBlock | AgentImageBlock)[];
      details?: unknown;
      isError: boolean;
    })
  | (AgentMessageIdentity & {
      role: "custom";
      customType: string;
      content: (AgentTextBlock | AgentImageBlock)[];
      display: boolean;
      details?: unknown;
    })
  | (AgentMessageIdentity & { role: "compactionSummary"; summary: string; tokensBefore: number });

/** A tool's output as rendered. */
export type AgentToolResult = { content: (AgentTextBlock | AgentImageBlock)[]; details?: unknown };

// ─── user interaction ────────────────────────────────────────────────────────

/** A structured question for the user. */
export type AgentUiQuestion = {
  kind: "choice" | "text" | "confirm";
  text: string;
  context?: string;
  options?: { title: string; description?: string }[];
  allowMultiple?: boolean;
  allowFreeform?: boolean;
  placeholder?: string;
};

/** A pending question; origin names the child session asking it. */
export type AgentUiRequest = {
  requestId: string;
  question: AgentUiQuestion;
  timeoutMs?: number;
  origin?: { childSessionId: string; runId: string; role: string };
};

/** The user's reply to a question. */
export type AgentUiAnswer = { selections?: string[]; text?: string; confirmed?: boolean; cancelled?: boolean };

// ─── events ──────────────────────────────────────────────────────────────────

/** One session event, discriminated by type. */
export type AgentSessionEvent =
  | { type: "agent_start" }
  | { type: "agent_end" }
  | { type: "agent_settled" }
  | { type: "turn_start"; turnIndex: number }
  | { type: "turn_end"; turnIndex: number }
  | { type: "message_start"; message: AgentSessionMessage }
  | {
      type: "message_delta";
      messageId: string;
      contentIndex: number;
      kind: "text" | "thinking" | "toolCall";
      phase: "start" | "delta" | "end";
      delta?: string;
      toolCallId?: string;
      toolName?: string;
    }
  | { type: "message_end"; message: AgentSessionMessage }
  | { type: "tool_execution_start"; toolCallId: string; toolName: string; args: unknown }
  | { type: "tool_execution_update"; toolCallId: string; toolName: string; partialResult: AgentToolResult }
  | { type: "tool_execution_end"; toolCallId: string; toolName: string; result: AgentToolResult; isError: boolean }
  | ({ type: "queue_update" } & AgentPromptQueue)
  | { type: "compaction_start"; reason: "manual" | "threshold" | "overflow" }
  | {
      type: "compaction_end";
      reason: "manual" | "threshold" | "overflow";
      result?: AgentCompactionResult;
      aborted?: boolean;
      errorMessage?: string;
    }
  | { type: "ui_request"; request: AgentUiRequest }
  | { type: "ui_request_end"; requestId: string; outcome: "answered" | "cancelled" | "expired" }
  | { type: "ui_notify"; message: string; level: "info" | "warning" | "error" }
  | { type: "model_changed"; model: AgentModelInfo }
  | { type: "thinking_level_changed"; level: string }
  | { type: "session_info"; name: string }
  | { type: "session_end"; reason: "stopped" | "crashed" | "host_error"; errorMessage?: string }
  | { type: "subagent_started"; runId: string; childSessionId: string; role: string; background: boolean }
  | {
      type: "subagent_finished";
      runId: string;
      childSessionId: string;
      role: string;
      status: "completed" | "failed" | "cancelled";
      cause?: string;
      usage?: AgentUsage;
      summary?: string;
    };

/** Payload of an agent.session.event notification; seq starts at 1 per session. */
export type AgentSessionEventEnvelope = {
  sessionId: string;
  tabId: string;
  workspaceId: string;
  seq: number;
  event: AgentSessionEvent;
};

// ─── commands ────────────────────────────────────────────────────────────────

/** agentSession.capabilities result. */
export type AgentSessionCapabilities = { protocol: number; minProtocol: number };

/** agentSession.start params. */
export type AgentSessionStartInput = {
  protocol: number;
  sessionId: string;
  tabId: string;
  paneId?: string;
  workspaceId: string;
  cwd: string;
  model?: AgentModelRef;
  thinkingLevel?: string;
};

/** agentSession.attach params; afterSeq is the last event the client handled. */
export type AgentSessionAttachInput = {
  protocol: number;
  sessionId: string;
  tabId?: string;
  workspaceId?: string;
  afterSeq?: number;
};

/** agentSession.attach result; a null replay means the client must resync with getMessages. */
export type AgentSessionAttachResult = { snapshot: AgentSessionSnapshot; replay: AgentSessionEventEnvelope[] | null };

/** agentSession.prompt params. */
export type AgentSessionPromptInput = {
  sessionId: string;
  text: string;
  images?: AgentPromptImage[];
  delivery?: AgentPromptDelivery;
};

/** agentSession.getMessages params; pages backwards from beforeEntryId. */
export type AgentSessionGetMessagesInput = { sessionId: string; beforeEntryId?: string; limit?: number };

/** agentSession.getMessages result. */
export type AgentSessionGetMessagesResult = { messages: AgentSessionMessage[]; hasMore: boolean };

/** One stored session in a cwd's history. */
export type AgentSessionSummary = {
  sessionId: string;
  timestamp: number;
  name?: string;
  previewText?: string;
  model?: string;
  cwd: string;
};

/** One live session the desktop can reattach to. */
export type AgentSessionActive = {
  sessionId: string;
  tabId: string;
  workspaceId: string;
  cwd: string;
  parentSessionId?: string;
};

/** A provider and whether it has a credential. */
export type AgentProviderInfo = {
  provider: string;
  configured: boolean;
  type?: "api_key" | "oauth";
  /** agentSession.login can sign in to the provider. */
  oauth?: boolean;
  /** That sign-in is a paid subscription. */
  subscription?: boolean;
};
