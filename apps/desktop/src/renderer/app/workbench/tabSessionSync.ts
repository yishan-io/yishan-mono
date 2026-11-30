import type { TabKindDefinition, TabSession } from "@renderer/app/contracts/tabs";
import { closeTab, requestTabFocus, setSelectedTab, splitPaneStore, tabStore } from "@renderer/domains/workbench";
import type { WorkbenchTab } from "@renderer/domains/workbench";

/**
 * Keeps one tab per Domain session: a session that appears gets a tab, a tab
 * whose session is gone is closed, and the tab bar's title and icon follow the
 * session. It compares against the tabs actually in the store, so a tab removed
 * by other code comes back while its session lives.
 */

// Transitional: the tab store's tab type is still per kind (tab plan, step 5).
function toTab(kind: string, session: TabSession): WorkbenchTab {
  const base = {
    id: session.key,
    workspaceId: session.workspaceId,
    title: session.title,
    pinned: false,
    modified: session.modified,
    preview: session.preview,
  };
  if (kind === "terminal") {
    return { ...base, kind, data: { title: session.title, agentKind: session.icon as never } };
  }
  if (kind === "agent-chat" || kind === "agent-subagent" || kind === "file" || kind === "media" || kind === "diff") {
    return { ...base, kind, data: {} };
  }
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

/**
 * Puts the new tab where the tab it replaces is: the same pane and position,
 * the same pinned state, and selected when the old tab was selected. Without a
 * layout for the old tab it stays where new tabs normally go.
 */
function addInPlaceOf(tab: WorkbenchTab, old: WorkbenchTab, reveal: boolean): void {
  tabStore.getState().addTab({ ...tab, pinned: old.pinned });
  const panes = splitPaneStore.getState();
  const pane = panes.getPaneForTab(old.workspaceId, old.id);
  if (!pane) return;
  const layout = panes.getLayout(old.workspaceId);
  panes.registerTabInPane(old.workspaceId, tab.id, pane.id);
  splitPaneStore.getState().reorderTab(old.workspaceId, pane.id, tab.id, old.id, "before");
  // Registering selects the tab and focuses its pane; only a reveal or the old tab being shown should do that.
  if (!reveal && pane.selectedTabId !== old.id) {
    splitPaneStore.getState().selectTab(old.workspaceId, pane.id, pane.selectedTabId);
    splitPaneStore.getState().setActivePane(old.workspaceId, layout.activePaneId);
  }
  const state = tabStore.getState();
  if (state.selectedTabId === old.id) setSelectedTab(tab.id);
  else if (state.selectedTabIdByWorkspaceId[old.workspaceId] === old.id) {
    tabStore.setState((current) => ({
      selectedTabIdByWorkspaceId: { ...current.selectedTabIdByWorkspaceId, [old.workspaceId]: tab.id },
    }));
  }
}

/**
 * The tab a new session takes over from: the one it names, or, for a new
 * preview that names none, the workspace's current preview of another kind.
 * Preview kinds share one slot per workspace without knowing each other: a
 * kind replaces its own preview itself, and the shell hands the slot over when
 * the previous preview belongs to another kind.
 */
function findTabToReplace(session: TabSession): { old?: WorkbenchTab; isOtherKindsPreview: boolean } {
  const tabs = tabStore.getState().tabs;
  if (session.replaces) return { old: tabs.find((item) => item.id === session.replaces), isOtherKindsPreview: false };
  if (!session.preview) return { isOtherKindsPreview: false };
  const old = tabs.find((item) => item.workspaceId === session.workspaceId && item.preview && item.id !== session.key);
  return { old, isOtherKindsPreview: Boolean(old) };
}

/** Adds the tab for a new session; returns the tab it took over from when that tab's session must end. */
function addSessionTab(kind: string, session: TabSession): WorkbenchTab | undefined {
  const tab = toTab(kind, session);
  const { old, isOtherKindsPreview } = findTabToReplace(session);
  if (old) addInPlaceOf(tab, old, Boolean(session.reveal));
  else tabStore.getState().addTab(tab);
  return isOtherKindsPreview ? old : undefined;
}

/** Brings the tabs of one kind in line with its sessions; returns the previews of other kinds that were replaced. */
function reconcileKind(def: TabKindDefinition): WorkbenchTab[] {
  const replacedPreviews: WorkbenchTab[] = [];
  const sessions = new Map(def.getSessions().map((session) => [session.key, session]));
  const tabs = tabStore.getState().tabs.filter((tab) => tab.kind === def.kind);
  const tabIds = new Set(tabs.map((tab) => tab.id));

  // New tabs first: a tab that replaces another takes its place before that one closes.
  for (const session of sessions.values()) {
    if (!tabIds.has(session.key)) {
      const replaced = addSessionTab(def.kind, session);
      if (replaced) replacedPreviews.push(replaced);
    } else {
      tabStore.getState().setTabProjection(session.key, {
        title: session.title,
        agentKind: session.icon as never,
        modified: session.modified,
        preview: session.preview,
      });
    }
    // A session that is already shown can be asked to reveal again (a chat opened twice).
    if (session.reveal) {
      reveal(def.kind, session.key);
      def.onRevealed?.(session.key);
    }
  }
  for (const tab of tabs) {
    if (!sessions.has(tab.id)) closeTab(tab.id);
  }
  return replacedPreviews;
}

/** Starts following the given kinds' sessions; returns the teardown. */
export function startTabSessionSync(kinds: readonly TabKindDefinition[]): () => void {
  const findKind = (kind: string) => kinds.find((def) => def.kind === kind);
  let reconciling = false;
  const reconcile = () => {
    if (reconciling) return;
    reconciling = true;
    let replacedPreviews: WorkbenchTab[] = [];
    try {
      for (const def of kinds) replacedPreviews = replacedPreviews.concat(reconcileKind(def));
      // A preview that another kind took the slot from ends its session; its tab closes in the next pass.
      for (const tab of replacedPreviews) findKind(tab.kind)?.onClose(tab.id);
    } finally {
      reconciling = false;
    }
    if (replacedPreviews.length > 0) reconcile();
  };
  const stops = [...kinds.map((def) => def.subscribe(reconcile)), tabStore.subscribe(reconcile)];
  reconcile();
  return () => {
    for (const stop of stops) stop();
  };
}
