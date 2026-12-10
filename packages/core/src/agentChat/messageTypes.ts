/** An agent conversation's messages as the Yishan apps show them (desktop and phone). */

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
