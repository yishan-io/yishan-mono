import type { HostEventEnvelope, HostEventName, HostEvents } from "@shared/contracts/hostEvents";
import { getDesktopEventBridge } from "./hostBridge";

export { ACTIONS, type AppAction, type AppActionPayload } from "@shared/contracts/actions";

/**
 * Main-process events, by name. Holds one subscription to the preload event
 * channel while anyone listens and hands each payload, unchanged, to the
 * listeners of its name. Outside Electron (tests, a plain browser) there is no
 * bridge and nothing is delivered.
 */

type AnyListener = (payload: never) => void;

const listenersByName = new Map<string, Set<AnyListener>>();
let stopChannel: (() => void) | null = null;

function dispatch(event: HostEventEnvelope): void {
  for (const listener of listenersByName.get(event.name) ?? []) {
    (listener as (payload: unknown) => void)(event.payload);
  }
}

/** Subscribes one listener to one host event; returns its teardown. */
export function subscribeHostEvent<Name extends HostEventName>(
  name: Name,
  listener: (payload: HostEvents[Name]) => void,
): () => void {
  let listeners = listenersByName.get(name);
  if (!listeners) {
    listeners = new Set();
    listenersByName.set(name, listeners);
  }
  listeners.add(listener);
  stopChannel ??= getDesktopEventBridge()?.subscribe(dispatch) ?? null;

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) listenersByName.delete(name);
    if (listenersByName.size === 0) {
      stopChannel?.();
      stopChannel = null;
    }
  };
}
