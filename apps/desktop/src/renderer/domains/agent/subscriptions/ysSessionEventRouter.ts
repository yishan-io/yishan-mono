import { subscribeDesktopRpcEvent } from "../daemon/daemonAgentProcedures";
import { AGENT_SESSION_EVENT_TOPIC, type AgentSessionEventEnvelope } from "../daemon/daemonAgentSessionTypes";

type RouterEntry = {
  sessionId: string;
  token: number;
  onEnvelope: (envelope: AgentSessionEventEnvelope) => void;
};

let nextToken = 1;
const routes = new Map<string, RouterEntry>();
let transportUnsubscribe: (() => void) | null = null;

function ensureTransportListener(): void {
  if (transportUnsubscribe) return;
  transportUnsubscribe = subscribeDesktopRpcEvent((envelope) => {
    if (envelope.method !== AGENT_SESSION_EVENT_TOPIC || !isSessionEventEnvelope(envelope.payload)) return;
    const route = routes.get(envelope.payload.tabId);
    if (route?.sessionId === envelope.payload.sessionId) {
      route.onEnvelope(envelope.payload);
    }
  });
}

function isSessionEventEnvelope(payload: unknown): payload is AgentSessionEventEnvelope {
  if (!payload || typeof payload !== "object") return false;
  const p = payload as Record<string, unknown>;
  const event = p.event as Record<string, unknown> | null | undefined;
  return (
    typeof p.sessionId === "string" &&
    typeof p.tabId === "string" &&
    typeof p.seq === "number" &&
    typeof event === "object" &&
    event !== null &&
    typeof event.type === "string"
  );
}

/**
 * Routes one tab's Yishan agent session events to its owner. Returns a
 * disposer; a disposer from an earlier registration of the same tab is a no-op.
 */
export function registerYsSessionEventRoute(opts: {
  tabId: string;
  sessionId: string;
  onEnvelope: (envelope: AgentSessionEventEnvelope) => void;
}): () => void {
  const token = nextToken++;
  routes.set(opts.tabId, { sessionId: opts.sessionId, token, onEnvelope: opts.onEnvelope });
  ensureTransportListener();
  return () => {
    if (routes.get(opts.tabId)?.token !== token) return;
    routes.delete(opts.tabId);
    if (routes.size === 0) {
      transportUnsubscribe?.();
      transportUnsubscribe = null;
    }
  };
}
