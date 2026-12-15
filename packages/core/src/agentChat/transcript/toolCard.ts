import { getMessageText } from "../messageText";
import type { AgentContentBlock, AgentMessage } from "../messageTypes";
import { isNonBlank, isRecord } from "../payload";
import type { SubagentRun } from "../subagentRun";
import { describeClaudeTool, isClaudeToolName } from "./claudeToolCard";
import { normalizeClaudeToolCall } from "./claudeTools";
import { isComputerUseTool, parseMcpToolName } from "./mcpToolName";
import { parseToolSearchQuery } from "./toolSearch";
import type { BackgroundCommandState, ResultDisplay, ToolCardModel, ToolExecutionState, ToolRenderer } from "./types";

type ToolCall = Extract<AgentContentBlock, { type: "toolCall" }>;

export type ToolCardInput = {
  call: ToolCall;
  result: AgentMessage | undefined;
  /** What the tool execution events reported; a result says more than they do. */
  reported: ToolExecutionState | undefined;
  /** Sub-agents the call started. */
  runs: readonly SubagentRun[];
  /** The shell command the call sent to the background. */
  background?: BackgroundCommandState;
  isTurnWorking: boolean;
};

export function buildToolCard({
  call: rawCall,
  result,
  reported,
  runs,
  background,
  isTurnWorking,
}: ToolCardInput): ToolCardModel {
  const call = normalizeClaudeToolCall(rawCall);
  const executionState = result ? (result.isError ? "failed" : "succeeded") : (reported ?? "unknown");
  const isAgent = call.name === "Agent";
  // An Agent call's result may only say that the sub-agent was accepted. A background command's call is done once
  // it started: the command runs on without holding up the chat, and its badge tells how it is doing.
  const state = isAgent ? getAgentState(executionState, result, runs) : executionState;
  const isError = result?.isError === true || state === "failed";
  const text = result ? getMessageText(result.content) : "";
  const shownResult: ResultDisplay | null =
    result && (text || result.details) ? { text, details: result.details, isError } : null;
  return {
    kind: "card",
    callId: call.id,
    toolCall: { id: call.id, name: call.name, arguments: call.arguments },
    renderer: selectRenderer(call.name, call.arguments, call.isStreaming === true, shownResult),
    result: shownResult,
    executionState,
    isError,
    isPending:
      state === "pending" ||
      state === "running" ||
      (state === "unknown" && !result && !(isAgent && runs.some((run) => run.isComplete))),
    isLive: state === "running",
    ...(isAgent ? getAgentFields(call, state, runs, isTurnWorking && !result && runs.length === 0) : {}),
    ...(background ? { backgroundCommand: background } : {}),
  };
}

function getAgentState(
  executionState: ToolExecutionState,
  result: AgentMessage | undefined,
  runs: readonly SubagentRun[],
): ToolExecutionState {
  const unfinished = runs.filter((run) => !run.isComplete);
  if (unfinished.length > 0) return unfinished.every((run) => run.state === "pending") ? "pending" : "running";
  if (result?.isError) return "failed";
  if (runs.length === 0) return executionState;

  for (const state of ["failed", "interrupted", "unknown"] as const) {
    if (runs.some((run) => run.state === state)) return state;
  }
  return "succeeded";
}

const AGENT_STATUS_LABELS: Partial<Record<ToolExecutionState, string>> = {
  succeeded: "completed",
  interrupted: "cancelled",
  pending: "queued",
};

function getAgentFields(
  call: ToolCall,
  state: ToolExecutionState,
  runs: readonly SubagentRun[],
  isPreparing: boolean,
): Pick<ToolCardModel, "agentLabel" | "agentStatusLabel" | "navigationTarget"> {
  const finishedRun = runs.find((run) => run.isComplete);
  const run = finishedRun ?? runs[0];
  const agentLabel = run?.agentName ?? (isNonBlank(call.arguments.agent) ? call.arguments.agent : "Agent");
  return {
    agentLabel,
    agentStatusLabel: state === "unknown" && isPreparing ? "preparing" : (AGENT_STATUS_LABELS[state] ?? state),
    navigationTarget: finishedRun && {
      childSessionId: finishedRun.childSessionId,
      agentId: finishedRun.agentId,
      title: agentLabel,
    },
  };
}

/**
 * A finished call without the arguments its card needs is shown by the generic card; a call whose arguments the
 * model is still writing gets its own card, filled in when they come.
 */
function selectRenderer(
  name: string,
  args: Readonly<Record<string, unknown>>,
  isStreaming: boolean,
  result: ResultDisplay | null,
): ToolRenderer {
  if (isClaudeToolName(name)) return describeClaudeTool(name, args, isStreaming, result) ?? { kind: "generic" };
  // A required argument: its value, "" while the arguments stream, else undefined (the generic card).
  const required = (value: unknown): string | undefined => (isNonBlank(value) ? value : isStreaming ? "" : undefined);
  switch (name) {
    case "read":
    case "edit":
    case "write": {
      const path = required(args.path);
      if (path !== undefined) return { kind: name === "read" ? "read" : "diff", path };
      break;
    }
    case "memory_read": {
      const slug = required(args.slug);
      if (slug !== undefined)
        return { kind: "memoryRead", slug, scope: isNonBlank(args.scope) ? args.scope : "project" };
      break;
    }
    case "bash": {
      const command = required(args.command);
      if (command !== undefined) return { kind: "bash", command };
      break;
    }
    case "Agent": {
      const [agent, prompt] = [required(args.agent), required(args.prompt)];
      if (agent !== undefined && prompt !== undefined) return { kind: "agent", agent, prompt };
      break;
    }
    case "grep":
    case "find": {
      const pattern = required(args.pattern);
      if (pattern !== undefined) return { kind: name, pattern };
      break;
    }
    case "ls":
      return { kind: "ls" };
    case "memory_search": {
      const query = required(args.query);
      if (query !== undefined) return { kind: "memorySearch", query };
      break;
    }
    case "ToolSearch": {
      const query = required(args.query);
      if (query !== undefined) return { kind: "toolSearch", ...parseToolSearchQuery(query) };
      break;
    }
    case "web_fetch": {
      if (isStreaming) return { kind: "webFetch", urls: [""] };
      const urls: unknown[] = Array.isArray(args.pages)
        ? args.pages.map((page: unknown) => (isRecord(page) ? page.url : undefined))
        : [args.url];
      const [first, ...rest] = urls;
      if (isNonBlank(first) && rest.every(isNonBlank)) return { kind: "webFetch", urls: [first, ...rest] };
      break;
    }
    case "ask_user":
      return { kind: "askUser" };
    case "memory_save":
      return { kind: "memorySave" };
    case "lsp_diagnostics":
    case "lsp_fix":
      return { kind: "lsp" };
    case "workspace_list":
    case "workspace_find":
    case "workspace_create":
    case "workspace_close":
      return { kind: "workspace", toolName: name };
    case "task_start":
    case "task_list":
    case "task_search":
    case "task_read":
    case "task_update":
    case "task_write":
    case "task_append_note":
    case "task_finish":
    case "task_link_workspace":
    case "task_template_read":
      return { kind: "task" };
    case "automation_list":
    case "automation_create":
    case "automation_update":
    case "automation_delete":
    case "automation_run":
    case "automation_runs":
    // The tools' names before automations; old transcripts still use them.
    case "scheduled_job_list":
    case "scheduled_job_create":
    case "scheduled_job_update":
    case "scheduled_job_delete":
    case "scheduled_job_run":
    case "scheduled_job_runs":
      return { kind: "automation" };
    case "codegraph_search":
    case "codegraph_callers":
    case "codegraph_callees":
    case "codegraph_impact":
    case "codegraph_explore":
    case "codegraph_node":
    case "codegraph_status":
    case "codegraph_files":
      return { kind: "codeGraph" };
    case "browser_list":
    case "browser_open":
    case "browser_reload":
    case "browser_console":
    case "browser_network":
    case "browser_snapshot":
    case "browser_screenshot":
    case "browser_eval":
    case "browser_click":
    case "browser_type":
      return { kind: "browser" };
  }
  const mcp = parseMcpToolName(name);
  if (!mcp) return { kind: "generic" };
  return { kind: isComputerUseTool(mcp) ? "computerUse" : "mcp", ...mcp };
}
