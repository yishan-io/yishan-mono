import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import type { BrowserAgentRequest } from "@shared/contracts/browserAgent";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { runAgentRequest } from "../agent-requests/runAgentRequest";

type Client = Pick<typeof daemonClient, "call" | "subscribeConnectionStatus">;

export type BrowserAgentHostDeps = {
  subscribe: SubscribeDaemonEvent;
  client: Client;
  run: (request: BrowserAgentRequest) => Promise<unknown>;
};

const defaultDeps: BrowserAgentHostDeps = {
  subscribe: subscribeDaemonEvent,
  client: daemonClient,
  run: runAgentRequest,
};

/**
 * Makes this window the daemon's browser host: it attaches as host on every
 * connect, runs agents' browser requests on the workspace's tabs and answers
 * each with its result or the error that stopped it.
 */
export function startBrowserAgentHost(deps: BrowserAgentHostDeps = defaultDeps): () => void {
  const { subscribe, client, run } = deps;
  const stopRequests = subscribe("browser.agent.request", (request) => {
    void answer(client, run, request);
  });
  const stopStatus = client.subscribeConnectionStatus((status) => {
    if (status !== "connected") return;
    client.call("browser.attachHost").catch((error: unknown) => {
      console.warn("Failed to attach as the browser host", getErrorMessage(error));
    });
  });
  return () => {
    stopRequests();
    stopStatus();
  };
}

async function answer(client: Client, run: BrowserAgentHostDeps["run"], request: BrowserAgentRequest): Promise<void> {
  let response: { requestId: string; result?: unknown; error?: string };
  try {
    response = { requestId: request.requestId, result: await run(request) };
  } catch (error) {
    response = { requestId: request.requestId, error: getErrorMessage(error) };
  }
  // The daemon drops a request that timed out or was cancelled; its late answer is refused.
  await client.call("browser.respond", response).catch(() => undefined);
}
