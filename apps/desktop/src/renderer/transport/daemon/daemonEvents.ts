import { subscribe, subscribeConnectionStatus } from "@renderer/transport/daemon";
import type { DaemonEventPayload, DaemonEventTopic } from "@shared/contracts/daemonEvents";

/**
 * Daemon events, by topic. The daemon pushes every event on one
 * `events.frontendStream` notification as `{ topic, payload }`; this module
 * holds that one subscription while anyone listens and hands each payload,
 * unchanged, to the listeners of its topic.
 */

type AnyListener = (payload: never) => void;

const listenersByTopic = new Map<string, Set<AnyListener>>();
let stopStream: (() => void) | null = null;

function dispatch(topic: string, payload: unknown): void {
  for (const listener of listenersByTopic.get(topic) ?? []) {
    (listener as (payload: unknown) => void)(payload);
  }
}

function startStream(): void {
  stopStream = subscribe(
    "events.frontendStream",
    undefined,
    (notification) => {
      const { topic, payload } = notification.payload as { topic: string; payload: unknown };
      dispatch(topic, payload);
    },
    { registerWithDaemon: true },
  );
}

export type { DaemonEventPayload, DaemonEventTopic };

/** Subscribes one listener to one daemon event topic; returns its teardown. */
export function subscribeDaemonEvent<Topic extends DaemonEventTopic>(
  topic: Topic,
  listener: (payload: DaemonEventPayload<Topic>) => void,
): () => void {
  let listeners = listenersByTopic.get(topic);
  if (!listeners) {
    listeners = new Set();
    listenersByTopic.set(topic, listeners);
  }
  listeners.add(listener);
  if (!stopStream) startStream();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) listenersByTopic.delete(topic);
    if (listenersByTopic.size === 0) {
      stopStream?.();
      stopStream = null;
    }
  };
}

/** The shape of `subscribeDaemonEvent`, for handlers that take it as a dependency in tests. */
export type SubscribeDaemonEvent = typeof subscribeDaemonEvent;

export type DaemonConnectionStatus = "connected" | "connecting" | "disconnected";

/** Subscribes one listener to the daemon connection status; the current status is emitted at once. */
export function subscribeDaemonConnectionStatus(listener: (status: DaemonConnectionStatus) => void): () => void {
  return subscribeConnectionStatus(listener);
}
