import type { ReactNode } from "react";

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

export type TabKindDefinition = {
  kind: string;
  /** Subscribes to the Domain state the sessions come from. */
  subscribe: (listener: () => void) => () => void;
  /** The sessions to show now. */
  getSessions: () => readonly TabSession[];
  /** The tab's content; `focusRequestKey` grows when the shell asks the content to take focus. */
  render: (key: string, view: { focusRequestKey: number }) => ReactNode;
  /** The user closed the tab: the Domain ends the session or stops showing it. */
  onClose: (key: string) => void;
  /** The tab was revealed; the Domain may drop its reveal request. */
  onRevealed?: (key: string) => void;
};
