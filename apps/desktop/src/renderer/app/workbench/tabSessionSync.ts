import type { TabKindDefinition, TabSession } from "@renderer/app/contracts/tabs";
import { closeTab, requestTabFocus, setSelectedTab, tabStore } from "@renderer/domains/workbench";
import type { WorkbenchTab } from "@renderer/domains/workbench";

/**
 * Keeps one tab per Domain session: a session that appears gets a tab, a tab
 * whose session is gone is closed, and the tab bar's title and icon follow the
 * session. It compares against the tabs actually in the store, so a tab removed
 * by other code comes back while its session lives.
 */

// Transitional: the tab store's tab type is still per kind (tab plan, step 5).
function toTab(kind: string, session: TabSession): WorkbenchTab {
  const base = { id: session.key, workspaceId: session.workspaceId, title: session.title, pinned: false };
  if (kind === "terminal") {
    return { ...base, kind, data: { title: session.title, agentKind: session.icon as never } };
  }
  if (kind === "agent-chat" || kind === "agent-subagent") return { ...base, kind, data: {} };
  throw new Error(`No tab shape for kind ${kind}`);
}

/** What takes focus when a tab of the kind is revealed: a terminal, or an agent chat's composer (not a read-only sub-agent view). */
const FOCUS_TARGET_BY_KIND: Record<string, "terminal" | "agent-composer" | undefined> = {
  terminal: "terminal",
  "agent-chat": "agent-composer",
};

function reveal(kind: string, key: string): void {
  setSelectedTab(key);
  const target = FOCUS_TARGET_BY_KIND[kind];
  if (!target) return;
  window.requestAnimationFrame(() => {
    if (tabStore.getState().tabs.some((tab) => tab.id === key)) requestTabFocus(key, target, "auto");
  });
}

function reconcileKind(def: TabKindDefinition): void {
  const sessions = new Map(def.getSessions().map((session) => [session.key, session]));
  const tabs = tabStore.getState().tabs.filter((tab) => tab.kind === def.kind);
  const tabIds = new Set(tabs.map((tab) => tab.id));

  for (const tab of tabs) {
    if (!sessions.has(tab.id)) closeTab(tab.id);
  }
  for (const session of sessions.values()) {
    const isNew = !tabIds.has(session.key);
    if (isNew) tabStore.getState().addTab(toTab(def.kind, session));
    else tabStore.getState().setTabProjection(session.key, { title: session.title, agentKind: session.icon as never });
    // A session that is already shown can be asked to reveal again (a chat opened twice).
    if (session.reveal) {
      reveal(def.kind, session.key);
      def.onRevealed?.(session.key);
    }
  }
}

/** Starts following the given kinds' sessions; returns the teardown. */
export function startTabSessionSync(kinds: readonly TabKindDefinition[]): () => void {
  let reconciling = false;
  const reconcile = () => {
    if (reconciling) return;
    reconciling = true;
    try {
      for (const def of kinds) reconcileKind(def);
    } finally {
      reconciling = false;
    }
  };
  const stops = [...kinds.map((def) => def.subscribe(reconcile)), tabStore.subscribe(reconcile)];
  reconcile();
  return () => {
    for (const stop of stops) stop();
  };
}
