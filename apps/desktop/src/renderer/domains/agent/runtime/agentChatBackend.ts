import { daemonClient } from "@renderer/transport/daemon";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import {
  clearPiSessionHandle,
  fetchAgentModels,
  recoverAgentSessionAfterReconnect,
  releasePiSession,
  stopPiSession,
} from "./agentSessionRuntime";
import {
  type AgentPromptImage,
  abortAgent,
  compactAgent,
  respondToAgentExtensionUiRequest,
  sendAgentPrompt,
  setAgentModel,
  setAgentThinkingLevel,
} from "./piCommands";
import { startAgentChatSession } from "./startAgentSession";
import {
  abortYsRun,
  compactYsSession,
  respondToYsUiRequest,
  sendYsPrompt,
  setYsModel,
  setYsThinkingLevel,
} from "./ysCommands";
import { loadYsModels } from "./ysSessionHydration";
import {
  dropYsSessionHandle,
  recoverYsChatSession,
  releaseYsSession,
  startYsChatSession,
  stopYsSession,
} from "./ysSessionRuntime";
import { sendYsSubagentPrompt } from "./ysSubagentCommands";

type UiResponse = { value?: string; confirmed?: boolean; cancelled?: boolean };

/**
 * The operations of a chat, served by its agent. Everything outside the agents'
 * own runtimes calls these, so pi and Yishan agent chats share every view.
 */
type AgentChatBackend = {
  start(id: string): Promise<void>;
  recoverAfterReconnect(id: string): Promise<void>;
  /** Stops the session; reads the chat before its first await, so the caller may remove it right after. */
  stop(id: string): Promise<void>;
  /** Drops the renderer's hold without stopping the session. */
  release(id: string): void;
  /** Forgets an ended session's handle, so a start resumes the session. */
  reset(id: string): void;
  rename(id: string, title: string): Promise<unknown>;
  /** The transcript file path; empty when there is none yet. */
  fetchFilePath(id: string, cwd: string): Promise<string>;
  sendPrompt(id: string, message: string, images: AgentPromptImage[]): Promise<void>;
  abort(id: string): Promise<void>;
  compact(id: string): Promise<void>;
  setModel(id: string, provider: string, modelId: string): Promise<void>;
  setThinkingLevel(id: string, level: string): Promise<void>;
  /** Answers the pending question with an option value, a confirmation, or a cancel. */
  respondToUiRequest(id: string, requestId: string, response: UiResponse): Promise<void>;
  /** Answers a pending choice with the user's own text instead of an option. */
  respondWithCustomText(id: string, requestId: string, text: string): Promise<void>;
  /** Makes a newly saved provider's models selectable. */
  onProviderSaved(id: string): Promise<void>;
};

const piBackend: AgentChatBackend = {
  start: (id) => startAgentChatSession(id),
  recoverAfterReconnect: async (id) => {
    const chat = agentSessionStore.getState().sessions[id];
    if (!chat) return;
    const { workspaceId, cwd, view } = chat;
    await recoverAgentSessionAfterReconnect({ sessionId: id, workspaceId, cwd, view });
  },
  stop: (id) => stopPiSession(id),
  release: (id) => releasePiSession(id),
  reset: (id) => clearPiSessionHandle(id),
  rename: (id, title) => daemonClient.call("pi.rename", { sessionId: id, title }),
  fetchFilePath: async (id, cwd) => (await daemonClient.call("pi.getSessionFile", { sessionId: id, cwd })).filePath,
  sendPrompt: (id, message, images) =>
    sendAgentPrompt({ tabId: id, sessionId: id, message, ...(images.length ? { images } : {}) }),
  abort: (id) => abortAgent({ tabId: id, sessionId: id }),
  compact: (id) => compactAgent({ sessionId: id }),
  setModel: (id, provider, modelId) => setAgentModel({ tabId: id, sessionId: id, provider, modelId }),
  setThinkingLevel: (id, level) => setAgentThinkingLevel({ tabId: id, sessionId: id, level }),
  respondToUiRequest: (id, requestId, response) =>
    respondToAgentExtensionUiRequest({ tabId: id, sessionId: id, requestId, ...response }),
  respondWithCustomText: async (id, requestId, text) => {
    // Pi's ask_user asks for free text as a second input request; answer it with the text.
    agentChatStore
      .getState()
      .setPendingUiAutoResponse(id, { sourceRequestId: requestId, targetMethod: "input", value: text });
    await respondToAgentExtensionUiRequest({
      tabId: id,
      sessionId: id,
      requestId,
      value: "__ask_user_freeform__",
    });
  },
  // Providers are saved for the Yishan agent, not in pi's auth.json, so restarting
  // the pi session would not reveal the new one.
  onProviderSaved: (id) => fetchAgentModels({ tabId: id, sessionId: id }),
};

const ysBackend: AgentChatBackend = {
  start: (id) => startYsChatSession(id),
  recoverAfterReconnect: (id) => recoverYsChatSession(id),
  stop: (id) => stopYsSession(id),
  release: (id) => releaseYsSession(id),
  reset: (id) => dropYsSessionHandle(id),
  rename: (id, title) => daemonClient.call("agentSession.rename", { sessionId: id, title }),
  fetchFilePath: async (id) => (await daemonClient.call("agentSession.getState", { sessionId: id })).sessionFile ?? "",
  sendPrompt: (id, message, images) =>
    agentSessionStore.getState().sessions[id]?.view === "subagent"
      ? sendYsSubagentPrompt(id, message, images)
      : sendYsPrompt({ sessionId: id, message, images }),
  abort: (id) => abortYsRun(id),
  compact: (id) => compactYsSession(id),
  setModel: (id, provider, modelId) => setYsModel(id, provider, modelId),
  setThinkingLevel: (id, level) => setYsThinkingLevel(id, level),
  respondToUiRequest: (id, requestId, response) => respondToYsUiRequest(id, requestId, response),
  respondWithCustomText: (id, requestId, text) => respondToYsUiRequest(id, requestId, { customText: text }),
  onProviderSaved: (id) => loadYsModels(id),
};

/** The operations of a chat; they are the one place that depends on which agent serves it. */
export function getAgentChatBackend(sessionId: string): AgentChatBackend {
  return agentSessionStore.getState().sessions[sessionId]?.agent === "ys" ? ysBackend : piBackend;
}
