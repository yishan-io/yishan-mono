// The client side of relay protocol v2 (apps/relay-worker/src/protocol.ts,
// apps/cli/internal/rpc/relay/protocol). A client speaks plain JSON-RPC to the daemon
// through the relay; these are the few frames the relay itself sends or answers.

/** Heartbeat request; the relay answers RELAY_PONG_FRAME by exact text match. */
export const RELAY_PING_FRAME = '{"jsonrpc":"2.0","method":"relay.ping"}';
/** The relay's answer to RELAY_PING_FRAME. */
export const RELAY_PONG_FRAME = '{"jsonrpc":"2.0","method":"relay.pong"}';

/** Notification telling a client whether the daemon of its node is connected. */
export const RELAY_METHOD_NODE_STATUS = "relay.nodeStatus";

/** JSON-RPC error code the relay answers with when the daemon is not connected. */
export const RELAY_CODE_NODE_OFFLINE = -32002;

/** Whether the daemon of the node is connected to the relay. */
export type RelayNodeStatus = "online" | "offline";

/** Params of a RELAY_METHOD_NODE_STATUS notification. */
export type RelayNodeStatusParams = {
  status: RelayNodeStatus;
  /** The id the relay gave this client connection. */
  clientId: string;
};

/** Reads the params of a RELAY_METHOD_NODE_STATUS notification; null when they are not valid. */
export function parseRelayNodeStatus(params: unknown): RelayNodeStatusParams | null {
  if (typeof params !== "object" || params === null) {
    return null;
  }
  const { status, clientId } = params as Record<string, unknown>;
  if ((status !== "online" && status !== "offline") || typeof clientId !== "string") {
    return null;
  }
  return { status, clientId };
}
