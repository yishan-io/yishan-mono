import type { PaneLeaf, SplitPaneNode } from "../../state/split-pane";
import type { Tab } from "../../state/tabs";

export function collectPaneLeaves(node: SplitPaneNode | null | undefined): PaneLeaf[] {
  if (!node) {
    return [];
  }

  if (node.kind === "leaf") {
    return [node];
  }
  return [...collectPaneLeaves(node.first), ...collectPaneLeaves(node.second)];
}

export type TabBarDescriptor = {
  id: string;
  title: string;
  pinned: boolean;
  kind?: string;
  isDirty?: boolean;
  isTemporary?: boolean;
  /** Present for agent tabs: the Pi session id (the tab id). */
  sessionId?: string;
};

/** Converts a full Tab to the lightweight descriptor used by TabBar/SplitPaneGroup. */
export function toTabBarDescriptor(tab: Tab): TabBarDescriptor {
  return {
    id: tab.id,
    title: tab.title,
    pinned: tab.pinned,
    kind: tab.kind,
    isDirty: Boolean(tab.modified),
    isTemporary: Boolean(tab.preview),
    sessionId: tab.kind === "agent-chat" || tab.kind === "agent-subagent" ? tab.id : undefined,
  };
}
