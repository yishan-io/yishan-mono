import { createContext, type ReactNode, useContext, useSyncExternalStore } from "react";

/**
 * Tabs follow Domain sessions. Each Domain defines one TabKind for
 * its sessions; App registers the definitions, keeps one tab per session, and
 * renders each tab through its definition. Tabs hold only placement (pane,
 * order, selection, pinning); everything about the session stays in the Domain.
 */

/** One session a Domain shows as a tab. */
export type TabSession = {
  /** Unique within the kind; the tab's id. */
  key: string;
  workspaceId: string;
  title: string;
  /** An icon id the tab bar knows (for example an agent kind). */
  icon?: string;
  /** Select the tab when it appears. */
  shouldSelect?: boolean;
  /** The tab shows unsaved changes. */
  modified?: boolean;
  /** The tab is a workspace's preview: shown in italics and replaced by the next preview. */
  isPreview?: boolean;
  /**
   * The key of a session this one takes over from (a replaced preview, a
   * renamed file). When this session's tab appears it takes the old tab's
   * place (pane, position, pinned state, selection) and the old tab closes.
   */
  replaces?: string;
};

/** What the shell tells a tab's content about how it is shown. */
export type TabView = {
  /** The tab is selected, its workspace and window are shown, and no drag is going on. */
  active: boolean;
};

export type TabKind = {
  kind: string;
  /** Subscribes to the Domain state the sessions come from. */
  subscribe: (listener: () => void) => () => void;
  /** The sessions to show now. */
  getSessions: () => readonly TabSession[];
  /** The tab's content. */
  render: (key: string, view: TabView) => ReactNode;
  /**
   * Keep the content mounted while the tab is not shown, so the session keeps
   * working in the background (an agent chat attaches when it mounts).
   */
  keepMounted?: boolean;
  /** What takes focus when a tab of the kind is revealed (none: nothing, for example a read-only view). */
  focusTarget?: TabFocusTarget;
  /** The user closed the tab: the Domain ends the session or stops showing it. */
  onClose: (key: string) => void;
  /** The icon the tab bar shows for a tab of the kind (none: no icon). */
  renderIcon?: (tab: Pick<TabSession, "key" | "title" | "icon">) => ReactNode;
  /** A small extra the tab bar shows after the title, such as a terminal's ports (none: nothing). */
  renderTrailing?: (tab: Pick<TabSession, "key">) => ReactNode;
  /** The tab was revealed; the Domain may drop its reveal request. */
  onRevealed?: (key: string) => void;
  /** The user made the tab permanent (double click, pin, "keep open"); the Domain ends its preview. */
  onPromote?: (key: string) => void;
};

/** The tab shown in the active workspace, as far as a Domain view needs to know. */
export type SelectedTab = { kind: string; key: string; workspaceId: string } | undefined;

export type TabFocusTarget = "agent-composer" | "terminal" | "browser-address";
export type TabFocusKind = "auto" | "manual";

export type TabFocusRequest = {
  target: TabFocusTarget;
  kind: TabFocusKind;
};

/**
 * Tab focus intent: a tab that was just revealed asks its content to take
 * focus. App records the intent; the Domain's content interprets it (an agent
 * chat focuses its composer, a terminal focuses its screen) and consumes it.
 */
export type TabFocusApi = {
  /** The outstanding request for one tab, if any. */
  get: (tabId: string) => TabFocusRequest | undefined;
  /** Marks the request for one tab as handled; returns whether there was one. */
  consume: (tabId: string) => boolean;
  /** Calls the listener for every new request; returns the unsubscribe function. */
  subscribe: (listener: (tabId: string, request: TabFocusRequest) => void) => () => void;
};

/**
 * What a Domain view may ask of the tab system; App provides it. The object is
 * stable: the selected tab is read through a subscription (`useSelectedTab`),
 * so a selection change re-renders only the views that read it.
 */
export type TabsApi = {
  /** Selects the tab for `key`; its workspace keeps showing it. */
  select: (key: string) => void;
  /**
   * Puts the tab for `key` in the pane opposite the pane that shows `besideKey`
   * (splitting when there is none) and selects it. `besideKey` defaults to the
   * tab selected in the active pane of the workspace. Does nothing while either
   * tab does not exist.
   */
  openInOppositePane: (key: string, besideKey?: string) => void;
  focus: TabFocusApi;
  /** The selected tab now; the same object until the selection changes. */
  getSelectedTab: () => SelectedTab;
  /** Calls the listener when the selected tab may have changed; returns the unsubscribe function. */
  subscribeSelectedTab: (listener: () => void) => () => void;
};

/** A tabs API that does nothing: the default without a provider, and a base for test doubles. */
export const inertTabsApi: TabsApi = {
  select: () => {},
  openInOppositePane: () => {},
  focus: { get: () => undefined, consume: () => false, subscribe: () => () => {} },
  getSelectedTab: () => undefined,
  subscribeSelectedTab: () => () => {},
};

const TabsContext = createContext<TabsApi>(inertTabsApi);

/** Provides the tabs API to nested views. */
export const TabsProvider = TabsContext.Provider;

/** Reads the tabs API; without a provider the calls do nothing. */
export function useTabs(): TabsApi {
  return useContext(TabsContext);
}

/** Reads the selected tab (the one the tab system shows now); undefined while there is none. */
export function useSelectedTab(): SelectedTab {
  const tabs = useTabs();
  return useSyncExternalStore(tabs.subscribeSelectedTab, tabs.getSelectedTab);
}
