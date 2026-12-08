const CLIENT_SOCKET_PATH = "/client/ws";

/**
 * The relay URL a client opens to reach one node's daemon. React Native cannot
 * set WebSocket headers, so the token goes in the query. The query is built by
 * hand because React Native's URLSearchParams is incomplete.
 */
export function buildRelaySocketUrl(relayBaseUrl: string, nodeId: string, accessToken: string): string {
  const base = relayBaseUrl.replace(/\/+$/, "").replace(/^http(s?):\/\//, "ws$1://");
  return `${base}${CLIENT_SOCKET_PATH}?nodeId=${encodeURIComponent(nodeId)}&token=${encodeURIComponent(accessToken)}`;
}
