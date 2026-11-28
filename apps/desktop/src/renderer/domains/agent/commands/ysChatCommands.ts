import { tabStore } from "@renderer/domains/workbench";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import { isAgentSessionBusy } from "../chat/agentChatTypes";
import { getAgentSessionErrorReason } from "../daemon/agentSessionErrors";
import {
  abortAgentSession,
  compactAgentSession,
  promptAgentSession,
  renameAgentSession,
  respondAgentSessionUi,
  setAgentSessionModel,
  setAgentSessionThinkingLevel,
} from "../daemon/daemonAgentSessionProcedures";
import { flushAgentChatStreamBuffer } from "../runtime/agentChatStreamBuffer";
import { loadYsModels } from "../runtime/ysSessionHydration";
import {
  type EnsureYsSessionInput,
  ensureYsSession,
  recoverYsSessionAfterReconnect,
} from "../runtime/ysSessionRuntime";
import { agentChatStore } from "../state/agentChatStore";
import { type PendingUiResponse, toAgentModel, toUiAnswer } from "../subscriptions/ysWireMapping";

/** Images above this encoded size are refused before they reach the daemon. */
const MAX_PROMPT_IMAGE_ENCODED_BYTES = 4 * 1024 * 1024;

/** Opens the tab's Yishan agent session; a failure puts the tab in error. */
export async function startYsChatSession(opts: EnsureYsSessionInput): Promise<void> {
  try {
    await ensureYsSession(opts);
  } catch (error) {
    agentChatStore.getState().initSession(opts.tabId, opts.sessionId?.trim() || opts.tabId);
    agentChatStore.getState().setSessionError(opts.tabId, getErrorMessage(error));
  }
}

/** Recovers the tab's session after the daemon connection came back. */
export async function recoverYsChatSession(opts: EnsureYsSessionInput & { sessionId: string }): Promise<void> {
  await recoverYsSessionAfterReconnect(opts);
}

/** Sends a prompt; while a run is active it steers that run. */
export async function sendYsPrompt(opts: {
  tabId: string;
  sessionId: string;
  message: string;
  images?: { data: string; mimeType: string }[];
}): Promise<void> {
  const imageBytes = opts.images?.reduce((total, image) => total + image.data.length, 0) ?? 0;
  if (imageBytes > MAX_PROMPT_IMAGE_ENCODED_BYTES) {
    throw new Error("Images exceed the 4 MiB encoded limit. Please remove an image or paste smaller images.");
  }
  const isBusy = isAgentSessionBusy(agentChatStore.getState().sessionsByTabId[opts.tabId]?.state);
  const { disposition } = await promptAgentSession({
    sessionId: opts.sessionId,
    text: opts.message,
    ...(opts.images?.length ? { images: opts.images.map(({ data, mimeType }) => ({ data, mimeType })) } : {}),
    delivery: isBusy ? "steer" : "auto",
  });
  const store = agentChatStore.getState();
  store.clearTurnError(opts.tabId);
  if (disposition !== "started") return;
  // Show the run at once; message_start replaces this placeholder.
  if (!store.sessionsByTabId[opts.tabId]?.streamingMessage) {
    store.updateStreamingMessage(opts.tabId, {
      id: generateId(),
      role: "assistant",
      content: [],
      startedAtMs: Date.now(),
    });
  }
  store.setSessionState(opts.tabId, "running");
}

/** Interrupts the running turn. */
export async function abortYsRun(opts: { tabId: string; sessionId: string }): Promise<void> {
  flushAgentChatStreamBuffer(opts.tabId);
  await abortAgentSession({ sessionId: opts.sessionId });
}

/** Compacts the session's context; resolves when compaction ends. */
export async function compactYsSession(opts: { tabId: string; sessionId: string }): Promise<void> {
  try {
    await compactAgentSession({ sessionId: opts.sessionId });
  } catch (error) {
    if (getAgentSessionErrorReason(error) === "NOTHING_TO_COMPACT") {
      agentChatStore.getState().setSessionState(opts.tabId, "idle");
      return;
    }
    throw error;
  }
}

/** Switches the session's model. */
export async function setYsModel(opts: {
  tabId: string;
  sessionId: string;
  provider: string;
  modelId: string;
}): Promise<void> {
  const { model } = await setAgentSessionModel({
    sessionId: opts.sessionId,
    model: { provider: opts.provider, id: opts.modelId },
  });
  agentChatStore.getState().setCurrentModel(opts.tabId, toAgentModel(model));
}

/** Sets the reasoning effort; the store keeps the level the model allows. */
export async function setYsThinkingLevel(opts: { tabId: string; sessionId: string; level: string }): Promise<void> {
  const { level } = await setAgentSessionThinkingLevel({ sessionId: opts.sessionId, level: opts.level });
  agentChatStore.getState().setThinkingLevel(opts.tabId, level);
}

/** Answers the tab's pending question; a question that already ended is just dismissed. */
export async function respondToYsUiRequest(opts: {
  tabId: string;
  sessionId: string;
  requestId: string;
  response: PendingUiResponse;
}): Promise<void> {
  const store = agentChatStore.getState();
  const request = store.sessionsByTabId[opts.tabId]?.pendingUiRequest;
  if (request?.id !== opts.requestId) return;
  try {
    await respondAgentSessionUi({
      sessionId: opts.sessionId,
      requestId: opts.requestId,
      answer: toUiAnswer(request, opts.response),
    });
  } catch (error) {
    if (getAgentSessionErrorReason(error) !== "UI_REQUEST_EXPIRED") throw error;
  }
  if (agentChatStore.getState().sessionsByTabId[opts.tabId]?.pendingUiRequest?.id === opts.requestId) {
    agentChatStore.getState().clearPendingUiRequest(opts.tabId);
  }
}

/** Reloads the selectable models, e.g. after a provider credential was saved. */
export async function reloadYsModels(opts: { tabId: string }): Promise<void> {
  await loadYsModels(opts.tabId);
}

/** Renames the Yishan agent session behind one chat tab. */
export async function renameYsSessionByTab(tabId: string, title: string): Promise<void> {
  const tab = tabStore.getState().tabs.find((candidate) => candidate.id === tabId);
  const sessionId = tab?.kind === "agent-chat" ? tab.data.sessionId?.trim() : undefined;
  if (sessionId) {
    await renameAgentSession({ sessionId, title });
  }
}
