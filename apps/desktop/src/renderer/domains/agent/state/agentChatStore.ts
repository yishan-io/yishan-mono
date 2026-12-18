import type { BackgroundCommand, SubagentRun as WireSubagentRun } from "@yishan-io/core/daemon/generated";
import { castDraft } from "immer";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import { mergeHistory } from "../chat/mergeHistory";
import type { ToolExecutionObservation } from "../chat/toolExecution";
import type {
  AgentCompactionReason,
  AgentMessage,
  AgentModel,
  AgentPendingUiAutoResponse,
  AgentQueueState,
  AgentSessionState,
  AgentSessionStats,
  AgentSubagentCancelState,
} from "../chat/types";
import { createBackgroundCommandActions } from "./agentChatStoreBackgroundCommands";
import { applySessionToolExecution, settleSessionToolExecutions } from "./agentChatStoreExecution";
import {
  createHistoryRequestActions,
  type HistoryResponseOptions,
  matchesHistoryRequest,
} from "./agentChatStoreHistory";
import { createQuestionActions, type QuestionActions } from "./agentChatStoreQuestions";
import {
  type AgentCatalog,
  type AgentChatSessionData,
  createAgentChatSession,
  createSessionRemovalActions,
} from "./agentChatStoreSession";
import { refreshSessionTranscript } from "./agentChatStoreTranscript";
import { createYsSubagentActions } from "./agentChatStoreYsSubagents";
import {
  mergeAgentChatUsageLedgerHistory,
  reconcileAgentChatUsageLedgerStats,
  recordAgentChatUsageLedgerLiveMessages,
  recordAgentChatUsageLedgerStatsRequest,
} from "./agentChatUsageLedger";

export type AgentChatStoreState = QuestionActions & {
  sessionsByTabId: Record<string, AgentChatSessionData>;

  /** Applies validated main-session runtime evidence. */
  applyToolExecution: (tabId: string, observation: ToolExecutionObservation) => void;

  /** Settles only known unfinished execution evidence. */
  settleToolExecutions: (tabId: string, reason: "settled" | "interrupted") => void;

  // Actions
  initSession: (tabId: string, sessionId: string) => void;
  setSessionState: (tabId: string, state: AgentSessionState) => void;
  setTurnActive: (tabId: string, active: boolean) => void;
  setCompactionReason: (tabId: string, reason: AgentCompactionReason) => void;
  /** Shows the session as compacting and keeps the state it was in. */
  startCompaction: (tabId: string, reason: AgentCompactionReason) => void;
  /** Returns a compacting session to the state it was in before. */
  endCompaction: (tabId: string) => void;
  setSessionError: (tabId: string, error: string) => void;
  setTurnError: (tabId: string, error: string) => void;
  clearTurnError: (tabId: string) => void;
  appendMessage: (tabId: string, message: AgentMessage) => void;
  replaceMessages: (tabId: string, messages: AgentMessage[], response?: HistoryResponseOptions) => void;
  recordHistoryRequest: (tabId: string, sessionId: string, requestId: string) => boolean;
  clearHistoryRequest: (tabId: string, response: HistoryResponseOptions) => void;
  updateStreamingMessage: (tabId: string, message: AgentMessage) => void;
  finalizeStreamingMessage: (tabId: string) => void;
  setActiveCoreTurnAssistantId: (tabId: string, assistantId: string | null) => void;
  finalizeActiveCoreTurnAssistant: (tabId: string, endedAtMs: number) => void;
  setAvailableModels: (tabId: string, models: AgentModel[]) => void;
  setUnsupportedMethods: (tabId: string, methods: readonly string[]) => void;
  setAgentCatalog: (tabId: string, catalog: AgentCatalog) => void;
  setCurrentModel: (tabId: string, model: AgentModel) => void;
  setThinkingLevel: (tabId: string, level: string) => void;
  setPermissionMode: (tabId: string, mode: string | null) => void;
  recordSessionStatsRequest: (tabId: string, requestId: string) => void;
  setSessionStats: (tabId: string, stats: AgentSessionStats | null, requestId?: string) => void;
  setQueue: (tabId: string, queue: AgentQueueState) => void;
  setPendingUiAutoResponse: (tabId: string, response: AgentPendingUiAutoResponse) => void;
  /** Binds a detail to the actual retained parent cache by session identity. */
  setSubagentCancelState: (tabId: string, rowKey: string, state: AgentSubagentCancelState) => void;
  clearSubagentCancelState: (tabId: string, rowKey: string) => void;
  /** Replaces a Yishan agent chat's subagent runs with the daemon's records. */
  replaceYsSubagentRuns: (tabId: string, runs: readonly WireSubagentRun[]) => void;
  /** Adds or replaces one Yishan agent subagent run. */
  putYsSubagentRun: (tabId: string, run: WireSubagentRun) => void;
  /** Replaces a chat's background commands with the daemon's list. */
  replaceBackgroundCommands: (tabId: string, commands: readonly BackgroundCommand[]) => void;
  /** Adds or replaces one background command. */
  putBackgroundCommand: (tabId: string, command: BackgroundCommand) => void;
  clearPendingUiAutoResponse: (tabId: string) => void;
  /** Offers a prompt suggestion; one that comes while the session is not idle is out of date and dropped. */
  setPromptSuggestion: (tabId: string, suggestion: string) => void;
  markStateLoaded: (tabId: string) => void;
  removeSession: (tabId: string) => void;
  removeSessions: (tabIds: string[]) => void;
};

export const agentChatStore = create<AgentChatStoreState>()(
  immer((set) => ({
    sessionsByTabId: {},
    ...createHistoryRequestActions(set),
    ...createSessionRemovalActions(set),
    ...createQuestionActions(set),
    ...createYsSubagentActions(set),
    ...createBackgroundCommandActions(set),

    setPromptSuggestion: (tabId, suggestion) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session?.state === "idle") session.promptSuggestion = suggestion;
      });
    },

    applyToolExecution: (tabId, observation) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) applySessionToolExecution(session, observation);
      });
    },

    settleToolExecutions: (tabId, reason) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) settleSessionToolExecutions(session, reason);
      });
    },

    initSession: (tabId, sessionId) => {
      set((state) => {
        state.sessionsByTabId[tabId] = castDraft(createAgentChatSession(sessionId));
      });
    },

    setSessionState: (tabId, sessionState) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) {
          session.state = sessionState;
          // A suggestion is for the run that ended; the next one makes it out of date.
          if (sessionState !== "idle") session.promptSuggestion = null;
          refreshSessionTranscript(session);
        }
      });
    },

    setTurnActive: (tabId, active) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) {
          session.isTurnActive = active;
          refreshSessionTranscript(session);
        }
      });
    },

    setCompactionReason: (tabId, reason) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) {
          session.compactionReason = reason;
        }
      });
    },

    startCompaction: (tabId, reason) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        if (session.state !== "compacting") session.stateBeforeCompaction = session.state;
        session.compactionReason = reason;
        session.state = "compacting";
        refreshSessionTranscript(session);
      });
    },

    endCompaction: (tabId) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        // A run that started or settled meanwhile already set the state.
        if (session.state === "compacting") session.state = session.stateBeforeCompaction ?? "idle";
        session.stateBeforeCompaction = null;
        session.compactionReason = null;
        refreshSessionTranscript(session);
      });
    },

    setSessionError: (tabId, error) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) {
          session.state = "error";
          session.error = error;
          refreshSessionTranscript(session);
        }
      });
    },

    setTurnError: (tabId, error) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) {
          session.turnError = error;
        }
      });
    },

    clearTurnError: (tabId) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) {
          session.turnError = null;
        }
      });
    },

    appendMessage: (tabId, message) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.usageLedger = recordAgentChatUsageLedgerLiveMessages(session.usageLedger, [message]);
        // Deduplicate: skip if message with same id already exists.
        if (session.messages.some((m) => m.id === message.id)) return;
        session.messages.push(message);
        session.unconfirmedMessageIds[message.id] = true;
        refreshSessionTranscript(session);
      });
    },

    replaceMessages: (tabId, messages, response) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        if (response) {
          if (!matchesHistoryRequest(session, response)) return;
          session.pendingHistoryRequest = null;
        }
        const hasLiveStream =
          Boolean(session.streamingMessage) && (session.isTurnActive || session.state === "running");
        const historyMessages = hasLiveStream
          ? messages.filter((message) => message.id !== session.streamingMessage?.id)
          : messages;
        session.usageLedger = mergeAgentChatUsageLedgerHistory(
          session.usageLedger,
          historyMessages,
          !session.hasLoadedMessages,
        );
        session.messages = mergeHistory(historyMessages, session.messages, session.unconfirmedMessageIds);
        for (const message of historyMessages) delete session.unconfirmedMessageIds[message.id];
        session.hasLoadedMessages = true;
        if (!hasLiveStream) {
          session.streamingMessage = null;
          session.activeCoreTurnAssistantId = null;
        }
        refreshSessionTranscript(session);
      });
    },

    updateStreamingMessage: (tabId, message) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        // A delayed history response can contain an obsolete partial with this
        // ID. Once live streaming begins, it is the authoritative source.
        session.messages = session.messages.filter((committedMessage) => committedMessage.id !== message.id);
        session.streamingMessage = message;
        refreshSessionTranscript(session);
      });
    },

    finalizeStreamingMessage: (tabId) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session?.streamingMessage) return;
        const msg = session.streamingMessage;
        session.usageLedger = recordAgentChatUsageLedgerLiveMessages(session.usageLedger, [msg]);
        const existingMessageIndex = session.messages.findIndex((message) => message.id === msg.id);
        if (existingMessageIndex >= 0) {
          session.messages[existingMessageIndex] = msg;
        } else {
          session.messages.push(msg);
        }
        session.unconfirmedMessageIds[msg.id] = true;
        session.streamingMessage = null;
        refreshSessionTranscript(session);
      });
    },

    setActiveCoreTurnAssistantId: (tabId, assistantId) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) {
          session.activeCoreTurnAssistantId = assistantId;
        }
      });
    },

    finalizeActiveCoreTurnAssistant: (tabId, endedAtMs) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        const assistantId = session.activeCoreTurnAssistantId;
        session.activeCoreTurnAssistantId = null;
        if (!assistantId) return;
        const message = session.messages.find((candidate) => candidate.id === assistantId);
        if (!message || typeof message.startedAtMs !== "number") return;
        message.durationMs = Math.max(0, endedAtMs - message.startedAtMs);
        refreshSessionTranscript(session);
      });
    },

    setAvailableModels: (tabId, models) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.availableModels = models;
        session.hasLoadedModels = true;
        const firstModel = models[0];
        if (!session.currentModel && firstModel) {
          session.currentModel = firstModel;
        }
      });
    },

    setUnsupportedMethods: (tabId, methods) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) session.unsupportedMethods = [...methods];
      });
    },

    setAgentCatalog: (tabId, catalog) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) session.agentCatalog = castDraft(catalog);
      });
    },

    setCurrentModel: (tabId, model) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.currentModel = model;
      });
    },

    setThinkingLevel: (tabId, level) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.thinkingLevel = level;
      });
    },

    setPermissionMode: (tabId, mode) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.permissionMode = mode;
      });
    },

    recordSessionStatsRequest: (tabId, requestId) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) {
          session.usageLedger = recordAgentChatUsageLedgerStatsRequest(session.usageLedger, requestId);
        }
      });
    },

    setSessionStats: (tabId, stats, requestId) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (session) {
          session.sessionStats = stats;
          if (stats) {
            session.usageLedger = reconcileAgentChatUsageLedgerStats(session.usageLedger, stats, requestId);
          }
        }
      });
    },

    setQueue: (tabId, queue) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.queue = queue;
      });
    },

    setPendingUiAutoResponse: (tabId, response) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.pendingUiAutoResponse = response;
      });
    },

    setSubagentCancelState: (tabId, rowKey, cancelState) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.subagentCancelStates[rowKey] = cancelState;
      });
    },

    clearSubagentCancelState: (tabId, rowKey) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        delete session.subagentCancelStates[rowKey];
      });
    },

    clearPendingUiAutoResponse: (tabId) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.pendingUiAutoResponse = null;
      });
    },

    markStateLoaded: (tabId) => {
      set((state) => {
        const session = state.sessionsByTabId[tabId];
        if (!session) return;
        session.hasLoadedState = true;
      });
    },
  })),
);
