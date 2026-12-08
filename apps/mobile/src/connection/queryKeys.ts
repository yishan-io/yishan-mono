const DAEMON_QUERY_KEY_ROOT = "daemon";

/** Query key root for data read from a computer's daemon; without a node, the root of all of them. */
export function daemonQueryKey(nodeId?: string): readonly string[] {
  return nodeId ? [DAEMON_QUERY_KEY_ROOT, nodeId] : [DAEMON_QUERY_KEY_ROOT];
}
