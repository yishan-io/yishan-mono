import { daemonClient } from "@renderer/transport/daemon";
import { createDaemonEventSubscriber } from "@yishan-io/core/daemon";

export type { DaemonEventPayload, DaemonEventTopic, SubscribeDaemonEvent } from "@yishan-io/core/daemon";

/**
 * Subscribes one listener to one daemon event topic; returns its teardown. All
 * topics share one `events.frontendStream` subscription of `daemonClient`.
 */
export const subscribeDaemonEvent = createDaemonEventSubscriber(daemonClient);
