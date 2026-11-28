import {
  AGENT_LOGIN_EVENT_TOPIC,
  type AgentLoginEvent,
  type AgentLoginEventEnvelope,
} from "../daemon/daemonAgentLoginTypes";
import { subscribeDesktopRpcEvent } from "../daemon/daemonAgentProcedures";
import {
  cancelAgentSessionLogin,
  loginAgentSessionProvider,
  respondAgentSessionLogin,
} from "../daemon/daemonAgentSessionProcedures";

/** A running subscription sign-in. */
export type ProviderSignIn = {
  loginId: string;
  /** Answers a prompt; value is an option id for a select prompt. */
  respond: (promptId: string, value: string) => Promise<void>;
  cancel: () => Promise<void>;
  /** Stops listening; call it once the sign-in ended or its UI closed. */
  dispose: () => void;
};

function isLoginEnvelope(payload: unknown): payload is AgentLoginEventEnvelope {
  if (!payload || typeof payload !== "object") return false;
  const p = payload as Record<string, unknown>;
  const event = p.event as Record<string, unknown> | null | undefined;
  return typeof p.loginId === "string" && typeof event === "object" && event !== null && typeof event.type === "string";
}

/**
 * Starts a provider's subscription sign-in and delivers its events in order.
 * Listening starts before the request, so events the daemon sends before its
 * reply are kept and delivered once the login id is known.
 */
export async function startProviderSignIn(
  provider: string,
  onEvent: (event: AgentLoginEvent) => void,
): Promise<ProviderSignIn> {
  let loginId: string | null = null;
  let early: AgentLoginEventEnvelope[] = [];
  const unsubscribe = subscribeDesktopRpcEvent((envelope) => {
    if (envelope.method !== AGENT_LOGIN_EVENT_TOPIC || !isLoginEnvelope(envelope.payload)) return;
    if (loginId === null) {
      early.push(envelope.payload);
    } else if (envelope.payload.loginId === loginId) {
      onEvent(envelope.payload.event);
    }
  });
  try {
    loginId = (await loginAgentSessionProvider({ provider })).loginId;
  } catch (error) {
    unsubscribe();
    throw error;
  }
  const id = loginId;
  for (const envelope of early) {
    if (envelope.loginId === id) onEvent(envelope.event);
  }
  early = [];
  return {
    loginId: id,
    respond: (promptId, value) => respondAgentSessionLogin({ loginId: id, promptId, value }),
    cancel: () => cancelAgentSessionLogin({ loginId: id }),
    dispose: unsubscribe,
  };
}
