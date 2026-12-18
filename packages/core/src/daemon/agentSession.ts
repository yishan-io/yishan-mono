import type {
  AgentSessionModelInfo,
  BackgroundCommand,
  CompactionResult,
  PromptQueue,
  UIRequest,
  Usage,
} from "./generated";

/**
 * The parts of the Yishan agent's session protocol that the generated daemon
 * contract leaves `unknown`: its messages, its events and its error reasons.
 * The daemon side is `apps/cli/internal/nativeagent/service/wire_session_*.go`.
 */

/** The session protocol version this client speaks (`AgentSessionProtocol` in the daemon). */
export const AGENT_SESSION_PROTOCOL = 1;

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
  | "LOGIN_NOT_FOUND"
  | "SUBAGENT_NOT_FOUND"
  | "UNSUPPORTED"
  | "AGENT_UNAVAILABLE";

/** The agent a session runs: Yishan's own (ys) or Claude Code through stream-json. */
export type AgentSessionAgent = "ys" | "claude";

/** Text content. */
type AgentTextBlock = { type: "text"; text: string };

/** Model reasoning content. */
type AgentThinkingBlock = { type: "thinking"; thinking: string; redacted?: boolean };

/** A tool call made by the model. */
type AgentToolCallBlock = { type: "toolCall"; id: string; name: string; arguments: unknown };

/** Image content. */
type AgentImageBlock = { type: "image"; data: string; mimeType: string };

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
      usage?: Usage;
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
type AgentToolOutput = { content: (AgentTextBlock | AgentImageBlock)[]; details?: unknown };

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
  | { type: "tool_execution_update"; toolCallId: string; toolName: string; partialResult: AgentToolOutput }
  | { type: "tool_execution_end"; toolCallId: string; toolName: string; result: AgentToolOutput; isError: boolean }
  | ({ type: "queue_update" } & PromptQueue)
  | { type: "compaction_start"; reason: "manual" | "threshold" | "overflow" }
  | {
      type: "compaction_end";
      reason: "manual" | "threshold" | "overflow";
      result?: CompactionResult;
      aborted?: boolean;
      errorMessage?: string;
    }
  | { type: "ui_request"; request: UIRequest }
  | { type: "ui_request_end"; requestId: string; outcome: "answered" | "cancelled" | "expired" }
  | { type: "ui_notify"; message: string; level: "info" | "warning" | "error" }
  | { type: "model_changed"; model: AgentSessionModelInfo }
  | { type: "thinking_level_changed"; level: string }
  /** A Claude Code session's permission mode changed: switched from a client or by Claude itself. */
  | { type: "permission_mode_changed"; mode: string }
  | { type: "session_info"; name: string }
  | { type: "session_end"; reason: "stopped" | "crashed" | "host_error"; errorMessage?: string }
  | {
      /** A run waits for its turn (status "queued") or starts work ("running"); a queued run gets a second one. */
      type: "subagent_started";
      runId: string;
      childSessionId: string;
      role: string;
      background: boolean;
      status: "queued" | "running";
      prompt: string;
      /** The Agent call that started it; absent for a run the user started. */
      toolCallId?: string;
    }
  | {
      type: "subagent_finished";
      runId: string;
      childSessionId: string;
      role: string;
      status: "completed" | "failed" | "cancelled";
      cause?: string;
      usage?: Usage;
      summary?: string;
    }
  /** A shell command the agent runs in the background started or ended; status is "running" while it runs. */
  | ({ type: "background_command" } & BackgroundCommand)
  /** What the user will likely say next, offered after a run; never part of the conversation. A newer run makes it out of date. */
  | { type: "prompt_suggestion"; suggestion: string };

/** Payload of an agent.session.event notification; seq starts at 1 per session. */
export type AgentSessionEventEnvelope = {
  sessionId: string;
  tabId: string;
  workspaceId: string;
  seq: number;
  event: AgentSessionEvent;
};
