import type { TabFocusApi, TabFocusKind, TabFocusRequest, TabFocusTarget } from "@renderer/app/contracts/tabs";

/**
 * Tab-focus intent: one content-agnostic focus request for a newly revealed
 * tab. App records which tab should take focus and tells the listeners; the
 * Domain behind the tab interprets it through `useTabs().focus`.
 */

const pendingFocusByTabId = new Map<string, TabFocusRequest>();
const listeners = new Set<(tabId: string, request: TabFocusRequest) => void>();

/** Records one deferred focus intent for a tab and tells the mounted content. */
export function requestTabFocus(tabId: string, target: TabFocusTarget, kind: TabFocusKind): void {
  const request = { target, kind };
  pendingFocusByTabId.set(tabId, request);
  for (const listener of [...listeners]) listener(tabId, request);
}

/** What App gives Domain views (`useTabs().focus`). */
export const tabFocusApi: TabFocusApi = {
  get: (tabId) => pendingFocusByTabId.get(tabId),
  consume: (tabId) => pendingFocusByTabId.delete(tabId),
  subscribe: (listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Drops deferred focus intents for tabs that are no longer open. */
export function retainOpenTabFocus(openTabIds: ReadonlySet<string>): void {
  for (const tabId of pendingFocusByTabId.keys()) {
    if (!openTabIds.has(tabId)) {
      pendingFocusByTabId.delete(tabId);
    }
  }
}

/** Test-only reset. */
export function __resetTabFocusIntentForTests(): void {
  pendingFocusByTabId.clear();
  listeners.clear();
}
