import type { BackgroundCommandState, ToolExecutionState, TranscriptRow } from "@yishan-io/core/agentChat";
import type { SessionCommand, SessionSubagent } from "@yishan-io/core/daemon/generated";
import type { Draft } from "immer";
import type { RunningSubagent, SubagentRuns } from "../chat/subagentRuns";
import type {
  AgentCompactionReason,
  AgentMessage,
  AgentModel,
  AgentPendingUiAutoResponse,
  AgentPendingUiRequest,
  AgentQueueState,
  AgentSessionState,
  AgentSessionStats,
  AgentSubagentCancelState,
} from "../chat/types";
import type { YsSubagentRuns } from "../chat/ysSubagentRuns";
import type { AgentChatStoreState } from "./agentChatStore";
import type { HistoryRequest } from "./agentChatStoreHistory";
import { EMPTY_QUESTION_SET_DRAFT, type QuestionSetDraft } from "./agentChatStoreQuestions";
import { createAgentChatUsageLedger } from "./agentChatUsageLedger";

/** Display state for a live sub-agent progress row. */
/** Mutable state for one agent-chat tab. */
/** The slash commands and subagents a session's agent reported. */
export type AgentCatalog = { commands: readonly SessionCommand[]; subagents: readonly SessionSubagent[] };

export type AgentChatSessionData = {
  sessionId: string;
  historyRequestGeneration: number;
  pendingHistoryRequest: HistoryRequest | null;
  state: AgentSessionState;
  isTurnActive: boolean;
  activeCoreTurnAssistantId: string | null;
  compactionReason: AgentCompactionReason;
  /** The state the compaction in progress interrupted; an automatic one returns to it. */
  stateBeforeCompaction: AgentSessionState | null;
  /** What the transcript shows, derived from the messages and the facts below. */
  rows: readonly TranscriptRow[];
  /** What tool execution events reported, by call id. */
  toolExecutions: Record<string, ToolExecutionState>;
  subagentRuns: SubagentRuns;
  /** The Yishan agent's runs, as the daemon reports them; merged into `subagentRuns`. */
  ysSubagentRuns: YsSubagentRuns;
  /** Shell commands that went to the background, by the call that started them. */
  backgroundCommands: Record<string, BackgroundCommandState>;
  messages: AgentMessage[];
  streamingMessage: AgentMessage | null;
  availableModels: AgentModel[];
  /** The agentSession methods the session's agent does not serve; their controls are hidden. */
  unsupportedMethods: readonly string[];
  /** A Claude Code chat's own slash commands and subagents; empty for the Yishan agent. */
  agentCatalog: AgentCatalog;
  currentModel: AgentModel | null;
  thinkingLevel: string | null;
  /** A Claude Code chat's permission mode; null for the Yishan agent, which has none. */
  permissionMode: string | null;
  sessionStats: AgentSessionStats | null;
  usageLedger: ReturnType<typeof createAgentChatUsageLedger>;
  /** Messages received live that no history response has contained yet. */
  unconfirmedMessageIds: Record<string, true>;
  queue: AgentQueueState;
  pendingUiRequest: AgentPendingUiRequest | null;
  questionSetDraft: QuestionSetDraft;
  pendingUiAutoResponse: AgentPendingUiAutoResponse | null;
  runningSubagents: RunningSubagent[];
  subagentCancelStates: Record<string, AgentSubagentCancelState>;
  hasLoadedMessages: boolean;
  hasLoadedModels: boolean;
  hasLoadedState: boolean;
  error: string | null;
  turnError: string | null;
  /** What the user will likely say next, offered while the session is idle; null when there is none. */
  promptSuggestion: string | null;
};

/** Creates state for a newly registered agent-chat session. */
export function createAgentChatSession(sessionId: string): AgentChatSessionData {
  return {
    sessionId,
    historyRequestGeneration: 0,
    pendingHistoryRequest: null,
    state: "idle",
    isTurnActive: false,
    activeCoreTurnAssistantId: null,
    compactionReason: null,
    stateBeforeCompaction: null,
    rows: [],
    toolExecutions: {},
    subagentRuns: {},
    ysSubagentRuns: {},
    backgroundCommands: {},
    messages: [],
    streamingMessage: null,
    availableModels: [],
    unsupportedMethods: [],
    agentCatalog: { commands: [], subagents: [] },
    currentModel: null,
    thinkingLevel: null,
    permissionMode: null,
    sessionStats: null,
    usageLedger: createAgentChatUsageLedger(),
    unconfirmedMessageIds: {},
    queue: { steering: [], followUp: [] },
    pendingUiRequest: null,
    questionSetDraft: EMPTY_QUESTION_SET_DRAFT,
    pendingUiAutoResponse: null,
    runningSubagents: [],
    subagentCancelStates: {},
    hasLoadedMessages: false,
    hasLoadedModels: false,
    hasLoadedState: false,
    error: null,
    turnError: null,
    promptSuggestion: null,
  };
}

/** Removes sessions. */
export function createSessionRemovalActions(
  set: (recipe: (state: Draft<AgentChatStoreState>) => void) => void,
): Pick<AgentChatStoreState, "removeSession" | "removeSessions"> {
  return {
    removeSession: (tabId) => {
      set((state) => {
        delete state.sessionsByTabId[tabId];
      });
    },

    removeSessions: (tabIds) => {
      if (tabIds.length === 0) return;
      const removed = new Set(tabIds);
      set((state) => {
        state.sessionsByTabId = Object.fromEntries(
          Object.entries(state.sessionsByTabId).filter(([id]) => !removed.has(id)),
        );
      });
    },
  };
}
