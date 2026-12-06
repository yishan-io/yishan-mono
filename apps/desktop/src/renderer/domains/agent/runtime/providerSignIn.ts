import { daemonClient } from "@renderer/transport/daemon";
import { type DaemonEventPayload, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import type { AgentLoginEvent } from "@shared/contracts/agentLogin";

/** A running subscription sign-in. */
export type ProviderSignIn = {
  /** Answers a prompt; value is an option id for a select prompt. */
  respond: (promptId: string, value: string) => Promise<void>;
  cancel: () => Promise<void>;
  /** Stops listening; call it once the sign-in ended or its UI closed. */
  dispose: () => void;
};

/**
 * Starts a provider's subscription sign-in and delivers its events in order.
 */
export function startProviderSignIn(
  provider: string,
  onEvent: (event: AgentLoginEvent) => void,
): Promise<ProviderSignIn> {
  return startSignIn(async () => (await daemonClient.call("agentSession.login", { provider })).loginId, onEvent);
}

/**
 * Starts the OAuth sign-in to an MCP server, as a session in cwd sees it (only
 * the user's servers without cwd), and delivers its events in order.
 */
export function startMcpSignIn(
  server: string,
  cwd: string | undefined,
  onEvent: (event: AgentLoginEvent) => void,
): Promise<ProviderSignIn> {
  return startSignIn(async () => (await daemonClient.call("agentSession.mcpLogin", { server, cwd })).loginId, onEvent);
}

/**
 * Starts a sign-in with begin, which returns its login id, and delivers its
 * events in order. Listening starts before the call, so events the daemon
 * sends before its reply are kept and delivered once the login id is known.
 */
async function startSignIn(
  begin: () => Promise<string>,
  onEvent: (event: AgentLoginEvent) => void,
): Promise<ProviderSignIn> {
  let loginId: string | null = null;
  let early: DaemonEventPayload<"agent.login.event">[] = [];
  const unsubscribe = subscribeDaemonEvent("agent.login.event", (payload) => {
    if (loginId === null) early.push(payload);
    else if (payload.loginId === loginId) onEvent(payload.event);
  });
  let id: string;
  try {
    id = await begin();
  } catch (error) {
    unsubscribe();
    throw error;
  }

  loginId = id;
  for (const payload of early) {
    if (payload.loginId === id) onEvent(payload.event);
  }

  early = [];
  return {
    respond: async (promptId, value) => {
      await daemonClient.call("agentSession.respondLogin", { loginId: id, promptId, value });
    },
    cancel: async () => {
      await daemonClient.call("agentSession.cancelLogin", { loginId: id });
    },
    dispose: unsubscribe,
  };
}

/** Opens a sign-in page in the system browser, where the user's accounts are signed in. */
export async function openSignInPage(url: string): Promise<void> {
  // A page that does not open stays reachable: the sign-in panel shows its link.
  await getDesktopHostBridge()
    .apps.openUrl({ url })
    .catch(() => undefined);
}
