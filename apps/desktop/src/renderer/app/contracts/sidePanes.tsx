import { type ReactNode, createContext, useContext } from "react";

/** What a view placed in the workspace shell can read and do about the side panes; App provides it. */
export type SidePanes = {
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  onToggleLeftPane?: () => void;
  onToggleRightPane?: () => void;
  showLeftPane?: () => void;
  showRightPane?: () => void;
};

const SidePanesContext = createContext<SidePanes>({
  leftCollapsed: false,
  rightCollapsed: false,
  onToggleLeftPane: undefined,
  onToggleRightPane: undefined,
  showLeftPane: undefined,
  showRightPane: undefined,
});

/**
 * Shares workspace pane visibility and toggle controls with nested workspace views.
 */
export function SidePanesProvider({
  value,
  children,
}: {
  value: SidePanes;
  children: ReactNode;
}) {
  return <SidePanesContext.Provider value={value}>{children}</SidePanesContext.Provider>;
}

/**
 * Reads workspace pane visibility state and actions from context.
 */
export function useSidePanes(): SidePanes {
  return useContext(SidePanesContext);
}
