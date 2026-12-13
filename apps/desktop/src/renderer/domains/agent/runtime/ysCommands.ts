import { daemonClient } from "@renderer/transport/daemon";
import { generateId } from "@shared/ids/generateId";
import type { RequestAnswers } from "@yishan-io/core/agentChat";
import { getAgentSessionErrorReason } from "@yishan-io/core/daemon";
import { isAgentSessionBusy } from "../chat/types";
import { agentChatStore } from "../state/agentChatStore";
import { flushAgentChatStreamBuffer } from "./agentChatStreamBuffer";
import { type PendingUiResponse, toAgentModel, toUiAnswer } from "./ysWireMapping";

/** Images above this encoded size are refused before they reach the daemon. */
const MAX_PROMPT_IMAGE_ENCODED_BYTES = 4 * 1024 * 1024;

/** Manual compaction calls a model; allow far longer than the default request timeout. */
const COMPACT_TIMEOUT_MS = 10 * 60 * 1000;

/** Sends a prompt; while a run is active it steers that run. */
export async function sendYsPrompt(opts: {
  sessionId: string;
  message: string;
  images?: { data: string; mimeType: string }[];
}): Promise<void> {
  const { sessionId, message, images = [] } = opts;
  const imageBytes = images.reduce((total, image) => total + image.data.length, 0);
  if (imageBytes > MAX_PROMPT_IMAGE_ENCODED_BYTES) {
    throw new Error("Images exceed the 4 MiB encoded limit. Please remove an image or paste smaller images.");
  }
  const isBusy = isAgentSessionBusy(agentChatStore.getState().sessionsByTabId[sessionId]?.state);
  const { disposition } = await daemonClient.call("agentSession.prompt", {
    sessionId,
    text: message,
    ...(images.length ? { images: images.map(({ data, mimeType }) => ({ data, mimeType })) } : {}),
    delivery: isBusy ? "steer" : "auto",
  });
  const store = agentChatStore.getState();
  store.clearTurnError(sessionId);
  if (disposition !== "started") return;
  // Show the run at once; message_start replaces this placeholder.
  if (!store.sessionsByTabId[sessionId]?.streamingMessage) {
    store.updateStreamingMessage(sessionId, {
      id: generateId(),
      role: "assistant",
      content: [],
      startedAtMs: Date.now(),
    });
  }
  store.setSessionState(sessionId, "running");
}

/** Interrupts the running turn. */
export async function abortYsRun(sessionId: string): Promise<void> {
  flushAgentChatStreamBuffer(sessionId);
  await daemonClient.call("agentSession.abort", { sessionId });
}

/** Compacts the session's context; resolves when compaction ends. */
export async function compactYsSession(sessionId: string): Promise<void> {
  try {
    await daemonClient.call("agentSession.compact", { sessionId }, COMPACT_TIMEOUT_MS);
  } catch (error) {
    if (getAgentSessionErrorReason(error) === "NOTHING_TO_COMPACT") {
      agentChatStore.getState().setSessionState(sessionId, "idle");
    }
    // Shown as the turn error, which also makes the composer usable again.
    throw error;
  }
}

/** Switches the session's model. */
export async function setYsModel(sessionId: string, provider: string, modelId: string): Promise<void> {
  const { model } = await daemonClient.call("agentSession.setModel", { sessionId, model: { provider, id: modelId } });
  agentChatStore.getState().setCurrentModel(sessionId, toAgentModel(model));
}

/** Sets the reasoning effort; the store keeps the level the model allows. */
export async function setYsThinkingLevel(sessionId: string, level: string): Promise<void> {
  const result = await daemonClient.call("agentSession.setThinkingLevel", { sessionId, level });
  agentChatStore.getState().setThinkingLevel(sessionId, result.level);
}

/** Answers the chat's pending question; a question that already ended is just dismissed. */
export async function respondToYsUiRequest(
  sessionId: string,
  requestId: string,
  response: PendingUiResponse,
): Promise<void> {
  const request = agentChatStore.getState().sessionsByTabId[sessionId]?.pendingUiRequest;
  if (request?.id !== requestId) return;
  await sendAnswers(sessionId, requestId, { answer: toUiAnswer(request, response) });
}

/** Submits the answers to the chat's pending set of questions; a set that already ended is just dismissed. */
export async function submitYsQuestionSet(
  sessionId: string,
  requestId: string,
  answers: RequestAnswers,
): Promise<void> {
  if (agentChatStore.getState().sessionsByTabId[sessionId]?.pendingUiRequest?.id !== requestId) return;
  await sendAnswers(sessionId, requestId, answers);
}

async function sendAnswers(sessionId: string, requestId: string, answers: RequestAnswers): Promise<void> {
  try {
    await daemonClient.call("agentSession.respondUi", { sessionId, requestId, ...answers });
  } catch (error) {
    if (getAgentSessionErrorReason(error) !== "UI_REQUEST_EXPIRED") throw error;
  }

  if (agentChatStore.getState().sessionsByTabId[sessionId]?.pendingUiRequest?.id === requestId) {
    agentChatStore.getState().clearPendingUiRequest(sessionId);
  }
}
