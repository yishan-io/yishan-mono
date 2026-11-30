import { type ReactNode, createContext, useContext } from "react";

/**
 * Tabs follow Domain sessions. Each Domain defines one TabKindDefinition for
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
  reveal?: boolean;
};

/** What the shell tells a tab's content about how it is shown. */
export type TabView = {
  focusRequestKey: number;
  /** The tab is selected, its workspace and window are shown, and no drag is going on. */
  active: boolean;
};

export type TabKindDefinition = {
  kind: string;
  /** Subscribes to the Domain state the sessions come from. */
  subscribe: (listener: () => void) => () => void;
  /** The sessions to show now. */
  getSessions: () => readonly TabSession[];
  /** The tab's content; `focusRequestKey` grows when the shell asks the content to take focus. */
  render: (key: string, view: TabView) => ReactNode;
  /**
   * Keep the content mounted while the tab is not shown, so the session keeps
   * working in the background (an agent chat attaches when it mounts).
   */
  keepMounted?: boolean;
  /** The user closed the tab: the Domain ends the session or stops showing it. */
  onClose: (key: string) => void;
  /** The tab was revealed; the Domain may drop its reveal request. */
  onRevealed?: (key: string) => void;
};

/** Tab placement a Domain view may ask for; App provides it. */
export type TabsApi = {
  /**
   * Puts the tab for `key` in the pane opposite the pane that shows `besideKey`
   * (splitting when there is none) and selects it. Does nothing while either
   * tab does not exist.
   */
  openInOppositePane: (key: string, besideKey: string) => void;
};

const TabsContext = createContext<TabsApi>({ openInOppositePane: () => {} });

/** Provides the tab placement API to nested views. */
export const TabsProvider = TabsContext.Provider;

/** Reads the tab placement API; without a provider the calls do nothing. */
export function useTabs(): TabsApi {
  return useContext(TabsContext);
}
