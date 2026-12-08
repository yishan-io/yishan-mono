/** What a client of the Yishan relay (relay.yishan.io) needs beyond the daemon client. */
export {
  RELAY_CODE_NODE_OFFLINE,
  RELAY_METHOD_NODE_STATUS,
  RELAY_PING_FRAME,
  RELAY_PONG_FRAME,
  type RelayNodeStatus,
  type RelayNodeStatusParams,
  parseRelayNodeStatus,
} from "./clientProtocol";
