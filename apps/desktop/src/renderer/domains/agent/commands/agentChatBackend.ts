import { type AgentChatRuntime, type AgentChatSessionView, tabStore } from "@renderer/domains/workbench";
import { agentChatStore } from "../state/agentChatStore";
import { setAgentModel, setAgentThinkingLevel } from "../subscriptions/agentChatPiEventShared";
import {
  type AgentPromptImage,
  abortAgent,
  compactAgent,
  fetchAgentModels,
  recoverAgentSessionAfterReconnect,
  respondToAgentExtensionUiRequest,
  restartAgentSessionForProvider,
  sendAgentPrompt,
  startAgentChatSession,
} from "./agentChatCommands";
import {
  abortYsRun,
  compactYsSession,
  recoverYsChatSession,
  reloadYsModels,
  respondToYsUiRequest,
  sendYsPrompt,
  setYsModel,
  setYsThinkingLevel,
  startYsChatSession,
} from "./ysChatCommands";

type SessionRef = { tabId: string; sessionId: string };

type SessionPlacement = {
  tabId: string;
  workspaceId: string;
  cwd: string;
  sessionView: AgentChatSessionView;
  paneId?: string;
};

/**
 * The chat operations a view needs, served by the tab's agent. Views call
 * these instead of one agent's commands, so pi and Yishan agent tabs share
 * every view.
 */
export type AgentChatBackend = {
  start(opts: SessionPlacement & { sessionId?: string; subagentParentSessionId?: string }): Promise<void>;
  recoverAfterReconnect(opts: SessionPlacement & { sessionId: string }): Promise<void>;
  sendPrompt(opts: SessionRef & { message: string; images?: AgentPromptImage[] }): Promise<void>;
  abort(opts: SessionRef): Promise<void>;
  compact(opts: SessionRef): Promise<void>;
  setModel(opts: SessionRef & { provider: string; modelId: string }): Promise<void>;
  setThinkingLevel(opts: SessionRef & { level: string }): Promise<void>;
  /** Answers the pending question with an option value, a confirmation, or a cancel. */
  respondToUiRequest(
    opts: SessionRef & { requestId: string; value?: string; confirmed?: boolean; cancelled?: boolean },
  ): Promise<void>;
  /** Answers a pending choice with the user's own text instead of an option. */
  respondWithCustomText(opts: SessionRef & { requestId: string; text: string }): Promise<void>;
  /** Makes a newly saved provider's models selectable. */
  onProviderSaved(
    opts: SessionRef & { workspaceId: string; cwd: string; paneId?: string; providerId?: string; isBusy: boolean },
  ): Promise<void>;
};

const piBackend: AgentChatBackend = {
  start: (opts) => startAgentChatSession(opts),
  recoverAfterReconnect: (opts) => recoverAgentSessionAfterReconnect(opts),
  sendPrompt: (opts) => sendAgentPrompt(opts),
  abort: (opts) => abortAgent(opts),
  compact: ({ sessionId }) => compactAgent({ sessionId }),
  setModel: (opts) => setAgentModel(opts),
  setThinkingLevel: (opts) => setAgentThinkingLevel(opts),
  respondToUiRequest: (opts) => respondToAgentExtensionUiRequest(opts),
  respondWithCustomText: async ({ tabId, sessionId, requestId, text }) => {
    // Pi's ask_user asks for free text as a second input request; answer it with the text.
    agentChatStore
      .getState()
      .setPendingUiAutoResponse(tabId, { sourceRequestId: requestId, targetMethod: "input", value: text });
    await respondToAgentExtensionUiRequest({ tabId, sessionId, requestId, value: "__ask_user_freeform__" });
  },
  onProviderSaved: async ({ tabId, sessionId, workspaceId, cwd, paneId, providerId, isBusy }) => {
    // A busy session is left running; the provider applies to new sessions.
    if (!providerId || isBusy) {
      await fetchAgentModels({ tabId, sessionId });
      return;
    }
    await restartAgentSessionForProvider({ tabId, workspaceId, cwd, paneId, sessionId, providerId });
  },
};

const ysBackend: AgentChatBackend = {
  start: ({ tabId, workspaceId, cwd, sessionId, paneId }) =>
    startYsChatSession({ tabId, workspaceId, cwd, sessionId, paneId }),
  recoverAfterReconnect: ({ tabId, workspaceId, cwd, sessionId, paneId }) =>
    recoverYsChatSession({ tabId, workspaceId, cwd, sessionId, paneId }),
  sendPrompt: ({ images, ...opts }) =>
    sendYsPrompt({
      ...opts,
      ...(images?.length ? { images: images.map(({ data, mimeType }) => ({ data, mimeType })) } : {}),
    }),
  abort: (opts) => abortYsRun(opts),
  compact: (opts) => compactYsSession(opts),
  setModel: (opts) => setYsModel(opts),
  setThinkingLevel: (opts) => setYsThinkingLevel(opts),
  respondToUiRequest: ({ tabId, sessionId, requestId, value, confirmed, cancelled }) =>
    respondToYsUiRequest({ tabId, sessionId, requestId, response: { value, confirmed, cancelled } }),
  respondWithCustomText: ({ tabId, sessionId, requestId, text }) =>
    respondToYsUiRequest({ tabId, sessionId, requestId, response: { customText: text } }),
  onProviderSaved: ({ tabId }) => reloadYsModels({ tabId }),
};

/** Reads the agent from agent-chat tab data; tabs saved before the Yishan agent are pi. */
export function resolveAgentChatRuntime(data: { runtime?: AgentChatRuntime } | undefined): AgentChatRuntime {
  return data?.runtime === "ys" ? "ys" : "pi";
}

/** Returns the agent behind an open chat tab, for callers outside React. */
export function getAgentChatRuntime(tabId: string): AgentChatRuntime {
  const tab = tabStore.getState().tabs.find((candidate) => candidate.id === tabId);
  return resolveAgentChatRuntime(tab?.kind === "agent-chat" ? tab.data : undefined);
}

/** Returns the chat operations of an agent; each agent's operations are one stable object. */
export function getAgentChatBackend(runtime: AgentChatRuntime = "pi"): AgentChatBackend {
  return runtime === "ys" ? ysBackend : piBackend;
}
