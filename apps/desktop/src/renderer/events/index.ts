/**
 * Root event capability: the renderer's two event sources.
 *
 * - `subscribeDaemonEvent` — events the daemon pushes over its WebSocket.
 * - `subscribeHostEvent` — events the main process sends over the preload bridge.
 *
 * Each source is subscribed once and fanned out by event name; payloads are
 * delivered as sent. Root `events` may import root `rpc`, `platform` and
 * `shared` only; it must not import App, Domains, API or UI.
 */
export {
  subscribeDaemonConnectionStatus,
  subscribeDaemonEvent,
  type DaemonConnectionStatus,
  type SubscribeDaemonEvent,
} from "./daemonEvents";

export { subscribeHostEvent } from "./hostEvents";
export { ACTIONS, type AppAction, type AppActionPayload } from "../../shared/contracts/actions";
export type { DaemonEventPayload, DaemonEventTopic } from "../../shared/contracts/daemonEvents";
