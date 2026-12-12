/**
 * The daemon client shared by the Yishan apps: a JSON-RPC client over a
 * socket the app opens, the daemon event stream by topic, and the event
 * contracts. Method types are in `@yishan-io/core/daemon/generated`.
 */
export type * from "./agentLogin";
export type * from "./agentSession";
export { AGENT_SESSION_PROTOCOL } from "./agentSession";
export type * from "./browserAgent";
export { type ConnectionStatus, DaemonClient, type RpcClientOptions } from "./client";
export { createDaemonEventSubscriber, type SubscribeDaemonEvent } from "./events";
export type * from "./eventTypes";
export { NOTIFICATION_EVENT_TYPES, type NotificationEventType } from "./notificationEvents";
export { getAgentSessionErrorReason, isForbiddenError, isNotFoundError } from "./rpcErrors";
export {
  createTerminalStreams,
  isSessionNotFoundError,
  type TerminalStreamHandlers,
  type TerminalStreams,
  type TerminalSubscription,
} from "./terminalStream";
export type { DaemonNotification } from "./wire";
