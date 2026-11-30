export type TabStoreStateSlice = {
  tabs: WorkbenchTab[];
  selectedTabId: string;
  selectedTabIdByWorkspaceId: Record<string, string>;
};

/**
 * Workbench Tab types.
 *
 * A tab is placement only: the session it shows lives in a Domain store and
 * the tab follows it (app/workbench/tabSessionSync). `data` is empty for every
 * kind; what the tab bar shows comes from the session's projection (title,
 * icon, modified, preview).
 */

export type WorkbenchTabKind = "diff" | "file" | "media" | "terminal" | "browser" | "agent-chat" | "agent-subagent";

export type WorkbenchTabBase = {
  id: string;
  workspaceId: string;
  /** Projection of the session. */
  title: string;
  /** Projection of the session: an icon id the tab bar knows (a terminal's agent kind, a browser page's favicon URL). */
  icon?: string;
  pinned: boolean;
  /** Projection of the session: it has unsaved changes. */
  modified?: boolean;
  /** Projection of the session: the tab is its workspace's preview. */
  preview?: boolean;
};

/** One tab per kind (a union, so code can narrow on `kind`). */
export type WorkbenchTab = {
  [Kind in WorkbenchTabKind]: WorkbenchTabBase & { kind: Kind; data: Record<string, never> };
}[WorkbenchTabKind];
