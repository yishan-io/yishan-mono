export type TabStoreStateSlice = {
  tabs: Tab[];
  selectedTabId: string;
  selectedTabIdByWorkspaceId: Record<string, string>;
};

/**
 * Tab types.
 *
 * A tab is placement only: the session it shows lives in a Domain store and
 * the tab follows it (app/events/tabSessionSync). What the tab bar shows comes
 * from the session's projection (title, icon, modified, preview).
 */

export type Tab = {
  id: string;
  workspaceId: string;
  /** The tab kind's id; each kind is defined by a Domain (`TabKindDefinition`). */
  kind: string;
  /** Projection of the session. */
  title: string;
  /** Projection of the session: an icon id the tab kind knows (a terminal's agent kind, a browser page's favicon URL). */
  icon?: string;
  pinned: boolean;
  /** Projection of the session: it has unsaved changes. */
  modified?: boolean;
  /** Projection of the session: the tab is its workspace's preview. */
  preview?: boolean;
};
