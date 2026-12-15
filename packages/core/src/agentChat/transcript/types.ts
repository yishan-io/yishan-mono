import type { SubagentCompletion } from "../subagentCompletion";

export type ToolExecutionState = "unknown" | "pending" | "running" | "succeeded" | "failed" | "interrupted";

/** A shell command the agent runs in the background, such as a Claude Code `Bash` call with `run_in_background`. */
export type BackgroundCommandState = {
  readonly status: "running" | "completed" | "failed" | "stopped";
  /** The agent's id of the command, which stops it. */
  readonly taskId?: string;
  /** What the command does, in the agent's words. */
  readonly description?: string;
  /** The agent's line about the end, such as the exit code. */
  readonly summary?: string;
};

/** A call to one of Claude Code's own tools that share a one-line card. */
export type ClaudeToolRenderer = {
  readonly kind: "claudeTool";
  readonly tool: "TaskStop" | "Skill" | "WebSearch" | "SendMessage" | "Monitor";
  /** What the call is about, such as the command stopped or the query. */
  readonly subject: string;
  /** The rest of the call, such as the message sent; empty when there is none. */
  readonly detail: string;
  /** The result for reading; empty while there is none. */
  readonly output: string;
};

/** Which card shows a tool call, with the arguments that card needs. */
export type ToolRenderer =
  | ClaudeToolRenderer
  | {
      readonly kind: "generic" | "askUser" | "memorySave" | "lsp" | "task" | "automation" | "codeGraph" | "browser";
    }
  | {
      readonly kind: "workspace";
      readonly toolName: "workspace_list" | "workspace_find" | "workspace_create" | "workspace_close";
    }
  | { readonly kind: "read" | "diff"; readonly path: string }
  | { readonly kind: "memoryRead"; readonly slug: string; readonly scope: string }
  | { readonly kind: "bash"; readonly command: string }
  | { readonly kind: "agent"; readonly agent: string; readonly prompt: string }
  | { readonly kind: "grep"; readonly pattern: string }
  | { readonly kind: "find"; readonly pattern: string }
  | { readonly kind: "ls" }
  | { readonly kind: "memorySearch"; readonly query: string }
  /** Claude Code's ToolSearch: the tools it loads by name, or the keywords it searches for. */
  | { readonly kind: "toolSearch"; readonly mode: "load" | "search"; readonly subject: string }
  | { readonly kind: "webFetch"; readonly urls: readonly [string, ...string[]] }
  | { readonly kind: "mcp" | "computerUse"; readonly server: string; readonly tool: string };

export type ResultDisplay = {
  readonly text: string;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly isError: boolean;
};

/** One tool call with everything its card shows. */
export type ToolCardModel = {
  readonly kind: "card";
  readonly callId: string;
  readonly toolCall: {
    readonly id: string;
    readonly name: string;
    readonly arguments: Readonly<Record<string, unknown>>;
  };

  readonly renderer: ToolRenderer;
  readonly result: ResultDisplay | null;
  readonly executionState: ToolExecutionState;
  readonly isError: boolean;
  readonly isPending: boolean;
  readonly isLive: boolean;
  /** Only for `Agent` calls. */
  readonly agentStatusLabel?: string;
  readonly agentLabel?: string;
  readonly navigationTarget?: { readonly childSessionId: string; readonly agentId?: string; readonly title: string };
  /** Only for a shell command that went to the background. */
  readonly backgroundCommand?: BackgroundCommandState;
};

export type ThinkingDisplay = {
  readonly kind: "thinking";
  readonly key: string;
  readonly text: string;
  readonly summary: string | null;
  readonly hasDetails: boolean;
  readonly isStreaming: boolean;
};

/** One entry of a group's header text, translated where it is shown. */
export type GroupSummaryItem = {
  readonly key: "read" | "bash" | "edited" | "searched" | "listed" | "used";
  readonly count: number;
  readonly toolName?: string;
};

/** Tool calls in a row, with the thinking between them. */
export type ToolGroup = {
  readonly kind: "group";
  readonly id: string;
  readonly members: readonly (ThinkingDisplay | ToolCardModel)[];
  readonly pendingMembers: readonly (ThinkingDisplay | ToolCardModel)[];
  readonly summaryItems: readonly GroupSummaryItem[];
  readonly isLive: boolean;
};

export type TurnBlock =
  | ThinkingDisplay
  | ToolGroup
  | { readonly kind: "text"; readonly text: string; readonly isStreaming: boolean };

/** What the agent did and said between two other rows. */
export type TurnRow = {
  readonly kind: "turn";
  readonly id: string;
  readonly blocks: readonly TurnBlock[];
  /** The last message's text after its tool calls; its thinking too when it made no calls. */
  readonly summary: {
    readonly text: string | null;
    readonly thinking: readonly ThinkingDisplay[];
    readonly isStreaming: boolean;
  } | null;

  readonly isWorking: boolean;
  readonly startedAtMs?: number;
  readonly workedDurationMs: number | null;
};

export type UserRow = {
  readonly kind: "user";
  readonly id: string;
  readonly text: string;
  readonly timestampMs?: number;
};

export type TranscriptRow =
  | UserRow
  | TurnRow
  | { readonly kind: "completion"; readonly id: string; readonly completion: SubagentCompletion }
  /** A tool result whose call is not in the transcript. */
  | {
      readonly kind: "toolResult";
      readonly id: string;
      readonly toolName: string;
      readonly text: string;
      readonly isError: boolean;
    };
