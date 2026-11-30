import { type Mock, vi } from "vitest";
import type { DaemonEventPayload, DaemonEventTopic } from "../../shared/contracts/daemonEvents";
import type { SubscribeDaemonEvent } from "./daemonEvents";

/**
 * An in-memory stand-in for the daemon event stream: pass `subscribe` where a
 * handler takes `subscribeDaemonEvent`, then `emit` events as the daemon would.
 * `subscribed(topic)` and `unsubscribed(topic)` are spies that record each
 * subscription to a topic and each teardown of one.
 */
export function createDaemonEventTestBus() {
  const listenersByTopic = new Map<string, Set<(payload: unknown) => void>>();
  const subscribeSpies = new Map<string, Mock<(...args: unknown[]) => void>>();
  const unsubscribeSpies = new Map<string, Mock<(...args: unknown[]) => void>>();
  const spy = (spies: Map<string, Mock<(...args: unknown[]) => void>>, topic: string) => {
    let found = spies.get(topic);
    if (!found) {
      found = vi.fn<(...args: unknown[]) => void>();
      spies.set(topic, found);
    }
    return found;
  };

  const subscribe = ((topic: string, listener: (payload: unknown) => void) => {
    spy(subscribeSpies, topic)(listener);
    let listeners = listenersByTopic.get(topic);
    if (!listeners) {
      listeners = new Set();
      listenersByTopic.set(topic, listeners);
    }
    listeners.add(listener);
    return () => {
      spy(unsubscribeSpies, topic)();
      listeners.delete(listener);
    };
  }) as SubscribeDaemonEvent;

  return {
    subscribe,
    emit<Topic extends DaemonEventTopic>(topic: Topic, payload: DaemonEventPayload<Topic>): void {
      for (const listener of listenersByTopic.get(topic) ?? []) listener(payload);
    },
    subscribed: (topic: DaemonEventTopic) => spy(subscribeSpies, topic),
    unsubscribed: (topic: DaemonEventTopic) => spy(unsubscribeSpies, topic),
  };
}
