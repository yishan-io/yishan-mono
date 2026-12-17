import { type ComponentType, createContext, type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";

/**
 * The right pane follows Domain panels. Each Domain defines one
 * RightPanel per panel it owns; App lists them in order, shows one
 * icon button per available panel, and renders every panel through its
 * definition. Which panel is selected stays in App's layout store,
 * keyed by panel id.
 */

/** What the shell tells a panel's content about how it is shown. */
export type RightPanelView = {
  workspaceId: string;
  /** The panel is the selected one. Panels stay mounted while hidden. */
  active: boolean;
};

export type RightPanelBadge = {
  count: number;
  /** Something counted waits for the user: the badge turns red. */
  isAlert?: boolean;
};

export type RightPanel = {
  /** Unique; the value stored as the selected panel and used by commands that open a panel. */
  id: string;
  /** i18n key of the panel's name (tab button label and tooltip). */
  labelKey: string;
  icon: ComponentType<{ size?: number }>;
  /** The panel only exists for workspaces with git features. */
  requiresGit?: boolean;
  /** The shortcut whose key is shown in the tooltip. */
  shortcutId?: string;
  /** A hook returning the badge on the icon: its count (nothing shows for 0), red when it needs the user. */
  useBadge?: (workspaceId: string) => RightPanelBadge;
  render: (view: RightPanelView) => ReactNode;
};

/** Where a right-pane panel puts its header actions: the pane's tab row, while the panel's tab shows. */
export const RightPaneActionsSlot = createContext<HTMLElement | null>(null);

/** Shows a panel's actions in the pane's tab row; in place when the panel is shown anywhere else. */
export function RightPaneActions({ children }: { children: ReactNode }) {
  const slot = useContext(RightPaneActionsSlot);
  return slot ? createPortal(children, slot) : children;
}

/** Where a panel puts a view that covers its whole tab, such as one item's detail. */
export const RightPaneOverlaySlot = createContext<HTMLElement | null>(null);

/** Shows its content over the whole tab, under the tab row; in place when the panel is shown anywhere else. */
export function RightPaneOverlay({ children }: { children: ReactNode }) {
  const slot = useContext(RightPaneOverlaySlot);
  return slot ? createPortal(children, slot) : children;
}
