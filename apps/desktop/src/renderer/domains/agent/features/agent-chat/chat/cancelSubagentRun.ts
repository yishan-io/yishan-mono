import { daemonClient } from "@renderer/transport/daemon";
import { isAgentSessionBusy } from "../../../chat/types";
import { agentChatStore } from "../../../state/agentChatStore";

const SUBAGENT_CANCEL_STEER_MESSAGE_PREFIX = "The user cancelled sub-agent";

/**
 * How long to wait after sending /agent-stop for the run's terminal entry to
 * remove the row before reporting the cancel as failed. The extension force-
 * settles a hung run within its interrupt settle bound (~2s), so this bound
 * covers the round trip with margin.
 */
const SUBAGENT_CANCEL_CONFIRM_TIMEOUT_MS = 5_000;
const SUBAGENT_CANCEL_POLL_INTERVAL_MS = 250;

/**
 * Sends one `/agent-stop` prompt through the parent session without optimistic
 * chat-stream UI updates, then confirms the run actually ended.
 *
 * Marks the row "cancelling" first, then "failed" if no terminal entry removes
 * the row within the confirmation bound. The caller renders the feedback; nothing
 * is ever silently dropped.
 */
export async function cancelSubagentRun(opts: {
  tabId: string;
  sessionId: string;
  /** The child session, which is also the id of its row. */
  childSessionId: string;
  agentName: string;
}): Promise<void> {
  const { tabId, sessionId, childSessionId, agentName } = opts;
  agentChatStore.getState().setSubagentCancelState(tabId, childSessionId, { status: "cancelling" });

  try {
    const sessionState = agentChatStore.getState().sessionsByTabId[tabId]?.state;
    const streamingBehavior = isAgentSessionBusy(sessionState) ? "steer" : undefined;
    await daemonClient.call("pi.send", {
      sessionId,
      command: {
        type: "prompt",
        message: `/agent-stop ${childSessionId}`,
        streamingBehavior,
      },
    });

    if (streamingBehavior === "steer") {
      await daemonClient.call("pi.send", {
        sessionId,
        command: {
          type: "prompt",
          message: `${SUBAGENT_CANCEL_STEER_MESSAGE_PREFIX} ${agentName}. Do not retry that sub-agent. Continue without it and explain any missing work if needed.`,
          streamingBehavior: "steer",
        },
      });
    }
  } catch (error) {
    agentChatStore.getState().setSubagentCancelState(tabId, childSessionId, { status: "failed" });
    console.warn("[agentChatSubagentCommands] sub-agent cancel request failed", { tabId, error });
    return;
  }

  const runEnded = await waitForSubagentRowGone(tabId, childSessionId, SUBAGENT_CANCEL_CONFIRM_TIMEOUT_MS);
  if (runEnded) {
    agentChatStore.getState().clearSubagentCancelState(tabId, childSessionId);
    return;
  }

  agentChatStore.getState().setSubagentCancelState(tabId, childSessionId, { status: "failed" });
}

/** Resolves true once the cancelled run is gone, or false after the bound. */
function waitForSubagentRowGone(tabId: string, childSessionId: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (gone: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      resolve(gone);
    };
    const isRowGone = () => {
      const rows = agentChatStore.getState().sessionsByTabId[tabId]?.runningSubagents ?? [];
      return !rows.some((row) => row.childSessionId === childSessionId);
    };
    // The row may already be gone before the subscription observes a change.
    if (isRowGone()) {
      resolve(true);
      return;
    }
    const unsubscribe = agentChatStore.subscribe(() => {
      if (isRowGone()) {
        finish(true);
      }
    });
    const timer = setTimeout(() => finish(false), timeoutMs);
  });
}
