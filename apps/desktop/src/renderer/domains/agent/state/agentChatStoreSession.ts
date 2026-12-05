import type { Draft } from "immer";
import type { RunningSubagent, SubagentRuns } from "../chat/subagentRuns";
import type { SubagentSnapshot } from "../chat/transcript/subagentSnapshots.types";
import type { ToolExecutionState, TranscriptRow } from "../chat/transcript/types";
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
import { stopSubagentSnapshotDetail } from "./agentChatStoreSubagentSnapshots";
import { createAgentChatUsageLedger } from "./agentChatUsageLedger";

/** Display state for a live sub-agent progress row. */
export type AgentSubagentProgressTarget = {
  agentName: string;
  agentId: string;
  status: string;
  childSessionId?: string;
};

/** Mutable state for one agent-chat tab. */
export type AgentChatSessionData = {
  sessionId: string;
  historyRequestGeneration: number;
  pendingHistoryRequest: HistoryRequest | null;
  state: AgentSessionState;
  isTurnActive: boolean;
  activeCoreTurnAssistantId: string | null;
  compactionReason: AgentCompactionReason;
  /** What the transcript shows, derived from the messages and the facts below. */
  rows: readonly TranscriptRow[];
  /** What tool execution events reported, by call id. */
  toolExecutions: Record<string, ToolExecutionState>;
  subagentRuns: SubagentRuns;
  /** The Yishan agent's runs, as the daemon reports them; merged into `subagentRuns`. */
  ysSubagentRuns: YsSubagentRuns;
  messages: AgentMessage[];
  streamingMessage: AgentMessage | null;
  availableModels: AgentModel[];
  currentModel: AgentModel | null;
  thinkingLevel: string | null;
  sessionStats: AgentSessionStats | null;
  usageLedger: ReturnType<typeof createAgentChatUsageLedger>;
  /** Messages received live that no history response has contained yet. */
  unconfirmedMessageIds: Record<string, true>;
  queue: AgentQueueState;
  pendingUiRequest: AgentPendingUiRequest | null;
  pendingUiAutoResponse: AgentPendingUiAutoResponse | null;
  runningSubagents: RunningSubagent[];
  subagentProgressTargets: AgentSubagentProgressTarget[];
  subagentSnapshots: Record<string, SubagentSnapshot>;
  subagentSnapshotBinding: { parentSessionId: string; childSessionId: string } | null;
  subagentCancelStates: Record<string, AgentSubagentCancelState>;
  subagentSessionEndedAtMs: number | null;
  hasLoadedMessages: boolean;
  hasLoadedModels: boolean;
  hasLoadedState: boolean;
  error: string | null;
  turnError: string | null;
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
    rows: [],
    toolExecutions: {},
    subagentRuns: {},
    ysSubagentRuns: {},
    messages: [],
    streamingMessage: null,
    availableModels: [],
    currentModel: null,
    thinkingLevel: null,
    sessionStats: null,
    usageLedger: createAgentChatUsageLedger(),
    unconfirmedMessageIds: {},
    queue: { steering: [], followUp: [] },
    pendingUiRequest: null,
    pendingUiAutoResponse: null,
    runningSubagents: [],
    subagentProgressTargets: [],
    subagentSnapshots: {},
    subagentSnapshotBinding: null,
    subagentCancelStates: {},
    subagentSessionEndedAtMs: null,
    hasLoadedMessages: false,
    hasLoadedModels: false,
    hasLoadedState: false,
    error: null,
    turnError: null,
  };
}

/** Removes parent sessions while stopping their same-store live detail views. */
export function createSessionRemovalActions(
  set: (recipe: (state: Draft<AgentChatStoreState>) => void) => void,
): Pick<AgentChatStoreState, "removeSession" | "removeSessions"> {
  return {
    removeSession: (tabId) => {
      set((state) => {
        const parent = state.sessionsByTabId[tabId];
        for (const detail of Object.values(state.sessionsByTabId)) {
          if (parent && detail.subagentSnapshotBinding?.parentSessionId === parent.sessionId) {
            stopSubagentSnapshotDetail(detail);
          }
        }
        delete state.sessionsByTabId[tabId];
      });
    },

    removeSessions: (tabIds) => {
      if (tabIds.length === 0) return;
      const removed = new Set(tabIds);
      set((state) => {
        const parentIds = new Set(tabIds.map((id) => state.sessionsByTabId[id]?.sessionId));
        for (const detail of Object.values(state.sessionsByTabId)) {
          if (detail.subagentSnapshotBinding && parentIds.has(detail.subagentSnapshotBinding.parentSessionId)) {
            stopSubagentSnapshotDetail(detail);
          }
        }
        state.sessionsByTabId = Object.fromEntries(
          Object.entries(state.sessionsByTabId).filter(([id]) => !removed.has(id)),
        );
      });
    },
  };
}
