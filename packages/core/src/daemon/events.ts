import type { DaemonClient } from "./client";
import type { DaemonEventPayload, DaemonEventTopic } from "./eventTypes";

/**
 * Daemon events, by topic. The daemon pushes every event on one
 * `events.frontendStream` notification as `{ topic, payload }`; a subscriber
 * holds that one subscription while anyone listens and hands each payload,
 * unchanged, to the listeners of its topic.
 */

type AnyListener = (payload: never) => void;

/** Subscribes one listener to one daemon event topic; returns its teardown. */
export type SubscribeDaemonEvent = <Topic extends DaemonEventTopic>(
  topic: Topic,
  listener: (payload: DaemonEventPayload<Topic>) => void,
) => () => void;

/** Builds the topic subscriber of one client's daemon event stream. */
export function createDaemonEventSubscriber(client: Pick<DaemonClient, "subscribe">): SubscribeDaemonEvent {
  const listenersByTopic = new Map<string, Set<AnyListener>>();
  let stopStream: (() => void) | null = null;

  const dispatch = (topic: string, payload: unknown): void => {
    for (const listener of listenersByTopic.get(topic) ?? []) {
      (listener as (payload: unknown) => void)(payload);
    }
  };

  const startStream = (): void => {
    stopStream = client.subscribe(
      "events.frontendStream",
      undefined,
      (notification) => {
        const { topic, payload } = notification.payload as { topic: string; payload: unknown };
        dispatch(topic, payload);
      },
      { registerWithDaemon: true },
    );
  };

  return (topic, listener) => {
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
  };
}
