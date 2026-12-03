import { daemonClient } from "@renderer/transport/daemon";
import { generateId } from "@shared/ids/generateId";
import { isAgentSessionBusy } from "../chat/agentChatTypes";
import { agentChatStore } from "../state/agentChatStore";
import { flushAgentChatStreamBuffer } from "./agentChatStreamBuffer";

/** Inline Pi image content; data is raw base64, never a data URL or local path. */
export type AgentPromptImage = { type: "image"; data: string; mimeType: string };

// Pi echoes images in JSONL events; leave ample room below the daemon's 10 MiB line limit.
const MAX_PROMPT_IMAGE_ENCODED_BYTES = 4 * 1024 * 1024;

/** Sends a prompt command to the pi session. */
export async function sendAgentPrompt(opts: {
  tabId: string;
  sessionId: string;
  message: string;
  images?: AgentPromptImage[];
}): Promise<void> {
  const imageBytes = opts.images?.reduce((total, image) => total + image.data.length, 0) ?? 0;
  if (imageBytes > MAX_PROMPT_IMAGE_ENCODED_BYTES) {
    throw new Error("Images exceed the 4 MiB encoded limit. Please remove an image or paste smaller images.");
  }

  const tabSession = agentChatStore.getState().sessionsByTabId[opts.tabId];

  const isBusy = isAgentSessionBusy(tabSession?.state);
  await daemonClient.call("pi.send", {
    sessionId: opts.sessionId,
    command: {
      type: "prompt",
      message: opts.message,
      ...(opts.images?.length ? { images: opts.images } : {}),
      streamingBehavior: isBusy ? "steer" : undefined,
    },
  });

  agentChatStore.getState().clearTurnError(opts.tabId);
  if (isBusy) {
    return;
  }

  if (!agentChatStore.getState().sessionsByTabId[opts.tabId]?.streamingMessage) {
    agentChatStore.getState().updateStreamingMessage(opts.tabId, {
      id: generateId(),
      role: "assistant",
      content: [],
      startedAtMs: Date.now(),
    });
  }
  agentChatStore.getState().setSessionState(opts.tabId, "running");
}

/** Aborts the current agent operation. */
export async function abortAgent(opts: { tabId: string; sessionId: string }): Promise<void> {
  flushAgentChatStreamBuffer(opts.tabId);

  await daemonClient.call("pi.send", {
    sessionId: opts.sessionId,
    command: { type: "abort" },
  });
}

/** Manually compacts the current Pi session context. */
export async function compactAgent(opts: { sessionId: string }): Promise<void> {
  await daemonClient.call("pi.send", {
    sessionId: opts.sessionId,
    command: { type: "compact" },
  });
}

/** Sends one response to a pending RPC extension UI request. */
export async function respondToAgentExtensionUiRequest(opts: {
  tabId: string;
  sessionId: string;
  requestId: string;
  value?: string;
  confirmed?: boolean;
  cancelled?: boolean;
}): Promise<void> {
  const command: Record<string, unknown> = {
    type: "extension_ui_response",
    id: opts.requestId,
  };

  if (opts.cancelled === true) {
    command.cancelled = true;
  } else if (typeof opts.confirmed === "boolean") {
    command.confirmed = opts.confirmed;
  } else {
    command.value = opts.value ?? "";
  }

  await daemonClient.call("pi.send", {
    sessionId: opts.sessionId,
    command,
  });
  agentChatStore.getState().clearPendingUiRequest(opts.tabId);
}

/** Sets the model for the pi session. */
export async function setAgentModel(opts: {
  tabId: string;
  sessionId: string;
  provider: string;
  modelId: string;
}): Promise<void> {
  await daemonClient.call("pi.send", {
    sessionId: opts.sessionId,
    command: { type: "set_model", provider: opts.provider, modelId: opts.modelId },
  });
}

/** Sets the thinking level. */
export async function setAgentThinkingLevel(opts: {
  tabId: string;
  sessionId: string;
  level: string;
}): Promise<void> {
  await daemonClient.call("pi.send", {
    sessionId: opts.sessionId,
    command: { type: "set_thinking_level", level: opts.level },
  });
  agentChatStore.getState().setThinkingLevel(opts.tabId, opts.level);
}
