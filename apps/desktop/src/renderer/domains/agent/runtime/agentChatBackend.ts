import { daemonClient } from "@renderer/transport/daemon";
import type { RequestAnswers } from "@yishan-io/core/agentChat";
import { agentSessionStore } from "../state/agentSessionStore";
import { setClaudePermissionMode } from "./claudeCommands";
import {
  abortYsRun,
  compactYsSession,
  respondToYsUiRequest,
  sendYsPrompt,
  setYsModel,
  setYsThinkingLevel,
  submitYsQuestionSet,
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

/** An image attached to a prompt, base64-encoded. */
export type AgentPromptImage = { data: string; mimeType: string };

/**
 * The operations of a chat, served by the Yishan agent or Claude Code. Everything
 * outside its runtime calls these.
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
  /** Switches a Claude Code chat's permission mode; the Yishan agent has none. */
  setPermissionMode(id: string, mode: string): Promise<void>;
  /** Answers the pending question with an option value, a confirmation, or a cancel. */
  respondToUiRequest(id: string, requestId: string, response: UiResponse): Promise<void>;
  /** Answers a pending choice with the user's own text instead of an option. */
  respondWithCustomText(id: string, requestId: string, text: string): Promise<void>;
  /** Submits the answers to every question of the pending set. */
  submitQuestionSet(id: string, requestId: string, answers: RequestAnswers): Promise<void>;
  /** Makes a newly saved provider's models selectable. */
  onProviderSaved(id: string): Promise<void>;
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
  setPermissionMode: () => Promise.reject(new Error("The Yishan agent has no permission mode")),
  respondToUiRequest: (id, requestId, response) => respondToYsUiRequest(id, requestId, response),
  respondWithCustomText: (id, requestId, text) => respondToYsUiRequest(id, requestId, { customText: text }),
  submitQuestionSet: (id, requestId, answers) => submitYsQuestionSet(id, requestId, answers),
  onProviderSaved: (id) => loadYsModels(id),
};

/**
 * A Claude Code chat: the daemon runs it behind the same session protocol, so
 * the session runtime and commands are the Yishan agent's. The thinking level
 * is Claude's effort level; Claude names its sessions itself.
 */
const claudeBackend: AgentChatBackend = {
  ...ysBackend,
  // The name stays local; Claude Code titles its sessions itself.
  rename: async () => undefined,
  fetchFilePath: async () => "",
  sendPrompt: (id, message, images) => sendYsPrompt({ sessionId: id, message, images }),
  setPermissionMode: (id, mode) => setClaudePermissionMode(id, mode),
  // Its models come with its snapshot, not from Yishan's providers.
  onProviderSaved: async () => undefined,
};

/** The operations of a chat. */
export function getAgentChatBackend(sessionId: string): AgentChatBackend {
  return agentSessionStore.getState().sessions[sessionId]?.agent === "claude" ? claudeBackend : ysBackend;
}
